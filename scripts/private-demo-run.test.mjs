import assert from 'node:assert/strict';
import { test } from 'node:test';
import { checkRun } from './private-demo-run.mjs';

const tag = 'airmanager-demo-preview-01';
const environment = 'airmanager-demo-preview';
const sha = 'a'.repeat(40);
const repo = 'demforce/AirManager';
const ref = 'refs/tags/' + tag;
const operatorId = 57765592;

function fixture() {
  const env = {
    GITHUB_REPOSITORY: repo, GITHUB_REPOSITORY_ID: '1289172179', GITHUB_EVENT_NAME: 'push',
    GITHUB_REF_TYPE: 'tag', GITHUB_REF: ref, GITHUB_WORKFLOW_REF: repo + '/.github/workflows/private-demo.yml@' + ref,
    GITHUB_SHA: sha, EXPECTED_SHA: sha, GITHUB_WORKFLOW_SHA: sha, GITHUB_RUN_ATTEMPT: '1',
    TAG_POLICY_ID: '51', OPERATOR_ID: String(operatorId), GITHUB_ACTOR_ID: String(operatorId), GITHUB_RUN_ID: '31',
  };
  const project = { full_name: repo, id: 1289172179, visibility: 'public', fork: false };
  const event = { created: true, deleted: false, forced: false, after: sha, ref, sender: { type: 'User', id: operatorId }, repository: project };
  const rule = { type: 'required_reviewers', prevent_self_review: false, reviewers: [{ type: 'User', reviewer: { id: operatorId } }] };
  const settings = { name: environment, id: 41, deployment_branch_policy: { custom_branch_policies: true, protected_branches: false }, protection_rules: [rule] };
  const policies = { total_count: 1, branch_policies: [{ id: 51, name: tag, type: 'tag' }] };
  const reviews = [{ state: 'approved', user: { id: operatorId, type: 'User' }, environments: [{ id: 41, name: environment }] }];
  const current = name => ({ ref: 'refs/' + name, object: { type: 'commit', sha } });
  const tip = current('heads/demo/preview-chiusa');
  const label = current('tags/' + tag);
  const responses = { '': project, '/git/ref/heads/demo/preview-chiusa': tip, ['/git/ref/tags/' + tag]: label,
    ['/environments/' + environment]: settings, ['/environments/' + environment + '/deployment-branch-policies']: policies,
    '/actions/runs/31/approvals': reviews, '/actions/runs/32/approvals': [] };
  return { env, event, tip, label, settings, policies, reviews, rule, api: path => responses[path] };
}

test('the original reviewed lightweight tag can run once after the sole operator approves in GitHub', () => {
  const f = fixture();
  checkRun(f.env, f.event, f.api, true);
  delete f.policies.branch_policies[0].type;
  checkRun(f.env, f.event, f.api, true);
  f.reviews.length = 0;
  checkRun(f.env, f.event, f.api, false);
  assert.throws(() => checkRun(f.env, f.event, f.api, true));
});
for (const [name, alter] of Object.entries({
  'a pull request': f => { f.env.GITHUB_EVENT_NAME = 'pull_request'; },
  'a fork': f => { f.event.repository.fork = true; },
  'another repository': f => { f.env.GITHUB_REPOSITORY_ID = '88'; },
  'another operator': f => { f.env.OPERATOR_ID = '22'; },
  'another actor': f => { f.env.GITHUB_ACTOR_ID = '22'; },
  'another sender': f => { f.event.sender.id = 22; },
  'a different account in all roles': f => {
    f.env.OPERATOR_ID = f.env.GITHUB_ACTOR_ID = '22';
    f.event.sender.id = f.rule.reviewers[0].reviewer.id = f.reviews[0].user.id = 22;
  },
  'an annotated tag': f => { f.label.object.type = 'tag'; },
  'branch movement': f => { f.tip.object.sha = 'b'.repeat(40); },
  'a recreated run attempt': f => { f.env.GITHUB_RUN_ATTEMPT = '2'; },
  'an update': f => { f.event.created = false; },
  'a forced push': f => { f.event.forced = true; },
  'debug': f => { f.env.RUNNER_DEBUG = '1'; },
  'a missing source pin': f => { delete f.env.EXPECTED_SHA; },
  'broader branch policies': f => { f.policies.total_count++; },
  'a replacement rule with the same name': f => { f.policies.branch_policies[0].id++; },
  'a similarly named branch': f => { f.policies.branch_policies[0].type = 'branch'; },
  'another required reviewer': f => { f.rule.reviewers[0].reviewer.id = 22; },
  'an additional required reviewer': f => { f.rule.reviewers.push({ type: 'User', reviewer: { id: 22 } }); },
  'self review prohibited': f => { f.rule.prevent_self_review = true; },
  'missing self review policy': f => { delete f.rule.prevent_self_review; },
  'approval by another user': f => { f.reviews[0].user.id = 22; },
  'approval by a bot': f => { f.reviews[0].user.type = 'Bot'; },
  'a rejected review': f => { f.reviews[0].state = 'rejected'; },
  'approval of another run': f => { f.env.GITHUB_RUN_ID = '32'; },
  'approval of another environment': f => { f.reviews[0].environments[0].id++; },
  'admin bypass enabled when reported by GitHub': f => { f.settings.can_admins_bypass = true; },
})) {
  test('refuses ' + name, () => {
    const f = fixture();
    alter(f);
    assert.throws(() => checkRun(f.env, f.event, f.api, true), /attestation failed/);
  });
}
