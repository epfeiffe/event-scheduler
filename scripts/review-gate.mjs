import { execFileSync } from 'node:child_process'
import { pathToFileURL } from 'node:url'

// Read a single snapshot instead of combining checks and reviews from different pushes.
const query = `query($number: Int!) {
  viewer { login }
  repository(owner: "epfeiffe", name: "event-scheduler") {
    pullRequest(number: $number) {
      state isDraft author { login } isCrossRepository
      baseRefName baseRefOid headRefName headRefOid mergeable reviewDecision
      reviewThreads(first: 100) { pageInfo { hasNextPage } nodes { isResolved } }
      commits(last: 1) {
        nodes {
          commit {
            oid
            statusCheckRollup {
              state
              contexts(first: 100) {
                pageInfo { hasNextPage }
                nodes {
                  ... on CheckRun { name conclusion status checkSuite { app { slug } workflowRun { databaseId } } }
                  ... on StatusContext { context state }
                }
              }
            }
          }
        }
      }
    }
  }
}`

export function checkDraft(args, run = execFileSync) {
  const [number, base, baseOid, head, headOid] = args
  const sha = /^[a-f0-9]{40}$/
  if (
    args.length !== 5 ||
    !/^[1-9]\d*$/.test(number) ||
    !base ||
    !head ||
    !sha.test(baseOid) ||
    !sha.test(headOid)
  ) {
    throw new Error('Expected PR number, base branch, base SHA, head branch and head SHA')
  }

  const { data, errors } = JSON.parse(
    run('gh', ['api', 'graphql', '-F', `number=${number}`, '-f', `query=${query}`], { encoding: 'utf8' }),
  )
  const pr = data?.repository?.pullRequest
  if (
    errors ||
    !pr ||
    !data.viewer?.login ||
    pr.author?.login !== data.viewer.login ||
    pr.isCrossRepository !== false ||
    pr.state !== 'OPEN' ||
    !pr.isDraft
  ) {
    return 'Expected your own open draft in epfeiffe/event-scheduler'
  }
  const commit = pr.commits.nodes[0]?.commit
  if (
    pr.baseRefName !== base ||
    pr.baseRefOid !== baseOid ||
    pr.headRefName !== head ||
    pr.headRefOid !== headOid ||
    commit?.oid !== headOid
  ) {
    return 'Branch or commit changed. Reconcile and review again'
  }
  if (pr.mergeable !== 'MERGEABLE') return 'Mergeability pending or conflicting'
  if (
    pr.reviewDecision === 'CHANGES_REQUESTED' ||
    pr.reviewThreads.pageInfo.hasNextPage ||
    pr.reviewThreads.nodes.some((thread) => !thread.isResolved)
  ) {
    return 'Outstanding review or incomplete thread list'
  }

  const checks = commit.statusCheckRollup
  if (checks?.state !== 'SUCCESS' || checks.contexts.pageInfo.hasNextPage) {
    return 'Checks pending, failing or incomplete'
  }
  const contexts = checks.contexts.nodes
  // Editing a PR reruns Quality without changing HEAD. Check the newest run for
  // this draft, including the parent it actually tested, before trusting its job.
  const endpoint = `repos/epfeiffe/event-scheduler/actions/workflows/quality.yml/runs?event=pull_request&head_sha=${headOid}`
  const { workflow_runs: runs } = JSON.parse(run('gh', ['api', endpoint], { encoding: 'utf8' }))
  const matches = (ref) => ref.number === Number(number)
  const latest = runs
    .filter((job) => job.pull_requests.some(matches))
    .sort((a, b) => b.run_number - a.run_number)[0]
  const refs = latest?.pull_requests.find(matches)
  if (
    !refs ||
    refs.base.ref !== base ||
    refs.base.sha !== baseOid ||
    refs.head.ref !== head ||
    refs.head.sha !== headOid ||
    latest.head_sha !== headOid ||
    latest.conclusion !== 'success'
  ) {
    return 'Waiting for Quality on the reviewed PR and target'
  }
  const quality = contexts.some(
    (check) =>
      check.name === 'Lint, types and unit coverage' &&
      check.checkSuite?.app?.slug === 'github-actions' &&
      check.checkSuite.workflowRun?.databaseId === latest.id &&
      check.status === 'COMPLETED' &&
      check.conclusion === 'SUCCESS',
  )
  const preview = contexts.find((check) => check.context === 'Vercel')
  if (!quality || preview?.state !== 'SUCCESS') {
    return 'Expected successful Quality and Vercel checks'
  }
  // The associated PR in the runs API tracks its current base even for old runs.
  // Use the coverage step's recorded environment to verify the actual comparison.
  const log = run('gh', ['run', 'view', String(latest.id), '-R', 'epfeiffe/event-scheduler', '--log'], {
    encoding: 'utf8',
    maxBuffer: 8 * 1024 * 1024,
  })
  const tested = log.match(/\tChanged line coverage \(90%\)\t[^\n]*\sBASE_SHA: ([a-f0-9]{40})\s*$/m)
  if (tested?.[1] !== baseOid) return 'Quality has not verified this base commit'
  run('git', ['merge-base', '--is-ancestor', baseOid, headOid])
  return null
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  const blocker = checkDraft(process.argv.slice(2))
  console.log(blocker ?? 'Draft checks passed')
  process.exitCode = blocker ? 1 : 0
}
