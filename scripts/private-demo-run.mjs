// Verify the public GitHub event and read-only GitHub attestations before using protected environment secrets.
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';

const repo = 'demforce/AirManager';
const repositoryId = '1289172179';
const branch = 'demo/preview-chiusa';
const tag = 'airmanager-demo-preview-01';
const environment = 'airmanager-demo-preview';

function requireMatch(condition) {
  if (!condition) throw new Error('Demo run attestation failed.');
}

export function checkRun(env, event, api, approved) {
  const ref = 'refs/tags/' + tag;
  const sha = env.GITHUB_SHA;
  requireMatch(env.GITHUB_REPOSITORY === repo && env.GITHUB_REPOSITORY_ID === repositoryId &&
    env.GITHUB_EVENT_NAME === 'push' && env.GITHUB_REF_TYPE === 'tag' && env.GITHUB_REF === ref &&
    env.GITHUB_WORKFLOW_REF === repo + '/.github/workflows/private-demo.yml@' + ref &&
    env.GITHUB_RUN_ATTEMPT === '1' && env.RUNNER_DEBUG !== '1' && env.GH_DEBUG === undefined &&
    /^[0-9a-f]{40}$/.test(sha) && sha === env.EXPECTED_SHA && env.GITHUB_WORKFLOW_SHA === sha &&
    /^[1-9]\d*$/.test(env.OPERATOR_ID) && env.GITHUB_ACTOR_ID === env.OPERATOR_ID &&
    /^[1-9]\d*$/.test(env.GITHUB_RUN_ID));
  requireMatch(event.created === true && event.forced === false && event.deleted === false && event.ref === ref &&
    event.after === sha && event.repository?.fork === false && event.repository.full_name === repo &&
    String(event.repository.id) === repositoryId && event.sender?.type === 'User' && String(event.sender.id) === env.OPERATOR_ID);
  const meta = api('');
  requireMatch(meta.full_name === repo && String(meta.id) === repositoryId && meta.visibility === 'public' && meta.fork === false);
  for (const name of ['heads/' + branch, 'tags/' + tag]) {
    const current = api('/git/ref/' + name);
    requireMatch(current.ref === 'refs/' + name && current.object.type === 'commit' && current.object.sha === sha);
  }
  const base = '/environments/' + environment;
  const settings = api(base);
  const reviewers = settings.protection_rules?.find(rule => rule.type === 'required_reviewers');
  // REST can omit the admin-bypass setting. The reviewer checks it in Settings before approving.
  requireMatch(settings.name === environment && Number.isSafeInteger(settings.id) && settings.can_admins_bypass !== true &&
    settings.deployment_branch_policy?.custom_branch_policies === true &&
    settings.deployment_branch_policy.protected_branches === false && reviewers?.prevent_self_review === true &&
    reviewers.reviewers.length > 0 && reviewers.reviewers.every(r => r.type === 'User' &&
      Number.isSafeInteger(r.reviewer.id) && String(r.reviewer.id) !== env.OPERATOR_ID));
  const rules = api(base + '/deployment-branch-policies');
  requireMatch(rules.total_count === 1 && rules.branch_policies?.length === 1 &&
    rules.branch_policies[0].name === tag);
  // Some REST versions omit the policy type. Pin the ID of the exact tag-only rule inspected in Settings.
  const policy = rules.branch_policies[0];
  requireMatch(/^[1-9]\d*$/.test(env.TAG_POLICY_ID) && String(policy.id) === env.TAG_POLICY_ID &&
    (policy.type === undefined || policy.type === 'tag'));
  if (approved) {
    const reviews = api('/actions/runs/' + env.GITHUB_RUN_ID + '/approvals');
    requireMatch(reviews.some(entry => entry.state === 'approved' && entry.user?.type === 'User' &&
      reviewers.reviewers.some(r => r.reviewer.id === entry.user.id) &&
      entry.environments?.some(e => e.name === environment && e.id === settings.id)));
  }
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  try {
    const mode = process.argv[2];
    requireMatch(mode === 'verify' || mode === 'approved');
    const event = JSON.parse(readFileSync(process.env.GITHUB_EVENT_PATH, 'utf8'));
    const api = path => JSON.parse(execFileSync('gh', ['api', '--hostname', 'github.com', 'repos/' + repo + path],
      { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'], timeout: 15000 }));
    checkRun(process.env, event, api, mode === 'approved');
  } catch {
    console.error('Demo run attestation failed.');
    process.exitCode = 1;
  }
}
