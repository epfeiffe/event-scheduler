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
                  ... on CheckRun { name conclusion status checkSuite { app { slug } workflowRun { workflow { name } } } }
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
  const quality = contexts.filter(
    (check) =>
      check.name === 'Lint, types and unit coverage' &&
      check.checkSuite?.app?.slug === 'github-actions' &&
      check.checkSuite.workflowRun?.workflow?.name === 'Quality',
  )
  const preview = contexts.filter((check) => check.context === 'Vercel')
  if (
    quality.length !== 1 ||
    quality[0].status !== 'COMPLETED' ||
    quality[0].conclusion !== 'SUCCESS' ||
    preview.length !== 1 ||
    preview[0].state !== 'SUCCESS'
  ) {
    return 'Expected successful Quality and Vercel checks'
  }
  // An old green check on the same head cannot cover a newly advanced parent.
  run('git', ['merge-base', '--is-ancestor', baseOid, headOid])
  return null
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  const blocker = checkDraft(process.argv.slice(2))
  console.log(blocker ?? 'Draft checks passed')
  process.exitCode = blocker ? 1 : 0
}
