import * as assert from 'assert';

import * as vscode from 'vscode';

import {
	createGhAuthStatusCoordinator,
	createSyncCoordinator,
	getActiveGitHubAccount,
	getGitHubAccessState,
	syncRepositories,
} from '../extension';

suite('GitHub Sign In', () => {
	test('registers sign-in, account-switch, status-refresh, and sync commands', async () => {
		const extension = vscode.extensions.all.find(candidate => candidate.packageJSON.name === 'github-sign-in');
		assert.ok(extension, 'extension should be available in the test host');
		await extension.activate();

		const commands = await vscode.commands.getCommands(true);
		assert.ok(commands.includes('github-sign-in.signIn'));
		assert.ok(commands.includes('github-sign-in.switchAccount'));
		assert.ok(commands.includes('github-sign-in.refresh'));
		assert.ok(commands.includes('github-sign-in.syncWorkspace'));
	});

	test('handles the active GitHub CLI account', () => {
		const state = getGitHubAccessState('octocat');

		assert.strictEqual(state.status, 'signed-in');
		assert.strictEqual(state.text, '$(github) octocat');
		assert.strictEqual(state.command, 'github-sign-in.switchAccount');
		assert.strictEqual(state.accountLabel, 'octocat');
		assert.match(state.tooltip, /Signed in to GitHub CLI as octocat/);
	});

	test('reads the active account from GitHub CLI status JSON', () => {
		const output = JSON.stringify({
			hosts: {
				'github.com': [
					{ login: 'other', active: false, state: 'success' },
					{ login: 'octocat', active: true, state: 'success' },
				],
			},
		});

		assert.strictEqual(getActiveGitHubAccount(output), 'octocat');
		assert.strictEqual(getActiveGitHubAccount(output, 'ghe.example.com'), undefined);
		assert.strictEqual(getActiveGitHubAccount(JSON.stringify({
			hosts: {
				'ghe.example.com': [{ login: 'enterprise-user', active: true, state: 'success' }],
			},
		}), 'ghe.example.com'), 'enterprise-user');
		assert.strictEqual(getActiveGitHubAccount(JSON.stringify({ hosts: {} })), undefined);
	});

	test('ignores inactive and unsuccessful GitHub CLI accounts', () => {
		const output = JSON.stringify({
			hosts: {
				'github.com': [
					{ login: 'inactive', active: false, state: 'success' },
					{ login: 'expired', active: true, state: 'error' },
				],
			},
		});

		assert.strictEqual(getActiveGitHubAccount(output), undefined);
		assert.throws(() => getActiveGitHubAccount('not-json'));
	});

	test('shows a sign-in prompt when no GitHub CLI account is active', () => {
		const state = getGitHubAccessState(undefined);

		assert.strictEqual(state.status, 'signed-out');
		assert.strictEqual(state.text, '$(github) Sign in with GitHub CLI');
		assert.strictEqual(state.command, 'github-sign-in.signIn');
		assert.match(state.tooltip, /gh auth login/);
	});

	test('identifies when GitHub CLI is not installed', () => {
		const error = Object.assign(new Error('spawn gh ENOENT'), { code: 'ENOENT' });
		const state = getGitHubAccessState(undefined, error);

		assert.strictEqual(state.status, 'unavailable');
		assert.match(state.tooltip, /Install GitHub CLI/);
	});

	test('syncs repositories concurrently with a bounded worker count', async () => {
		const started: number[] = [];
		const resolveSyncs: Array<() => void> = [];
		const repositories = Array.from({ length: 7 }, (_, index) => ({
			rootUri: vscode.Uri.file(`/repo-${index}`),
			state: { remotes: [{}] },
			sync: () => {
				started.push(index);
				return new Promise<void>(resolve => resolveSyncs.push(resolve));
			},
		}));

		const syncPromise = syncRepositories(repositories);
		assert.deepStrictEqual(started, [0, 1, 2, 3]);
		for (const resolve of resolveSyncs.splice(0)) {
			resolve();
		}
		await new Promise<void>(resolve => setImmediate(resolve));
		assert.deepStrictEqual(started, [0, 1, 2, 3, 4, 5, 6]);
		for (const resolve of resolveSyncs.splice(0)) {
			resolve();
		}

		assert.deepStrictEqual(await syncPromise, { syncedCount: 7, failures: [] });
	});

	test('continues syncing after individual failures and skips repositories without remotes', async () => {
		const repositories = [
			{
				rootUri: vscode.Uri.file('/success'),
				state: { remotes: [{}] },
				sync: async () => undefined,
			},
			{
				rootUri: vscode.Uri.file('/failure'),
				state: { remotes: [{}] },
				sync: async () => {
					throw new Error('sync failed');
				},
			},
			{
				rootUri: vscode.Uri.file('/no-remote'),
				state: { remotes: [] },
				sync: async () => {
					assert.fail('repositories without remotes must not be synced');
				},
			},
		];

		assert.deepStrictEqual(await syncRepositories(repositories), {
			syncedCount: 1,
			failures: ['/failure: sync failed'],
		});
	});

	test('returns zero successes and no failures when all repositories lack remotes', async () => {
		const repositories = [{
			rootUri: vscode.Uri.file('/no-remote'),
			state: { remotes: [] },
			sync: async () => {
				assert.fail('repositories without remotes must not be synced');
			},
		}];

		assert.deepStrictEqual(await syncRepositories(repositories), { syncedCount: 0, failures: [] });
	});

	test('coalesces overlapping manual, launch, and task-completion sync requests', async () => {
		const showSuccessValues: boolean[] = [];
		const resolvers: Array<() => void> = [];
		let running = 0;
		let maximumRunning = 0;
		const requestSync = createSyncCoordinator(async showSuccess => {
			showSuccessValues.push(showSuccess);
			running += 1;
			maximumRunning = Math.max(maximumRunning, running);
			await new Promise<void>(resolve => resolvers.push(resolve));
			running -= 1;
		});

		const manualSync = requestSync(true);
		const duplicateManualSync = requestSync(true);
		await new Promise<void>(resolve => setImmediate(resolve));
		assert.deepStrictEqual(showSuccessValues, [true]);

		const launchSync = requestSync(false);
		const taskCompletionSync = requestSync(true);
		resolvers.shift()?.();
		await new Promise<void>(resolve => setImmediate(resolve));
		assert.deepStrictEqual(showSuccessValues, [true, true]);
		assert.strictEqual(maximumRunning, 1);

		resolvers.shift()?.();
		await Promise.all([manualSync, duplicateManualSync, launchSync, taskCompletionSync]);
		assert.strictEqual(maximumRunning, 1);
		assert.strictEqual(resolvers.length, 0);
	});

	test('runs a queued sync request even when the active sync fails', async () => {
		let attempts = 0;
		let rejectFirstAttempt: ((error: Error) => void) | undefined;
		const requestSync = createSyncCoordinator(async () => {
			attempts += 1;
			if (attempts === 1) {
				await new Promise<void>((_resolve, reject) => {
					rejectFirstAttempt = reject;
				});
			}
		});

		const activeSync = requestSync(false);
		await new Promise<void>(resolve => setImmediate(resolve));
		requestSync(true);
		rejectFirstAttempt?.(new Error('first sync failed'));
		await activeSync;
		assert.strictEqual(attempts, 2);
	});

		test('deduplicates simultaneous GitHub CLI status refreshes', async () => {
			let calls = 0;
			let resolveStatus: ((output: string) => void) | undefined;
			const coordinator = createGhAuthStatusCoordinator(
				async () => {
					calls += 1;
					return new Promise<string>(resolve => {
						resolveStatus = resolve;
					});
				},
				() => false,
			);

			const first = coordinator.refresh('github.com');
			const second = coordinator.refresh('github.com');
			assert.strictEqual(first, second);
			assert.strictEqual(calls, 1);
			resolveStatus?.('status');
			assert.strictEqual(await first, 'status');
			assert.strictEqual(await second, 'status');
		});

		test('caches recent GitHub CLI status for focus refreshes', async () => {
			let now = 1_000;
			let calls = 0;
			const coordinator = createGhAuthStatusCoordinator(
				async () => {
					calls += 1;
					return `status-${calls}`;
				},
				() => false,
				{ cacheLifetimeMs: 5_000, now: () => now },
			);

			assert.strictEqual(await coordinator.refresh('github.com'), 'status-1');
			now += 4_000;
			assert.strictEqual(await coordinator.refresh('github.com'), 'status-1');
			assert.strictEqual(calls, 1);
			now += 1_001;
			assert.strictEqual(await coordinator.refresh('github.com'), 'status-2');
			assert.strictEqual(calls, 2);
		});

		test('invalidates cached status for one post-authentication refresh', async () => {
			let calls = 0;
			const coordinator = createGhAuthStatusCoordinator(
				async () => `status-${++calls}`,
				() => false,
			);

			assert.strictEqual(await coordinator.refresh('github.com'), 'status-1');
			coordinator.invalidate();
			const first = coordinator.refresh('github.com');
			const second = coordinator.refresh('github.com');
			assert.strictEqual(first, second);
			assert.strictEqual(await first, 'status-2');
			assert.strictEqual(await second, 'status-2');
			assert.strictEqual(calls, 2);
		});

		test('does not start GitHub CLI status subprocesses during authentication tasks', async () => {
			let taskActive = true;
			let calls = 0;
			const coordinator = createGhAuthStatusCoordinator(
				async () => {
					calls += 1;
					return 'status';
				},
				() => taskActive,
			);

			assert.strictEqual(await coordinator.refresh('github.com'), undefined);
			assert.strictEqual(calls, 0);
			taskActive = false;
			assert.strictEqual(await coordinator.refresh('github.com'), 'status');
			assert.strictEqual(calls, 1);
		});
});
