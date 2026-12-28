// @vitest-environment node
import { beforeEach, expect, it, vi } from 'vitest'
import { checkDraft } from './review-gate.mjs'

const args = ['24', 'main', 'a'.repeat(40), 'feat/test', 'b'.repeat(40)]
const [number, baseRefName, baseRefOid, headRefName, headRefOid] = args
const viewer = { login: 'author' }
const quality = {
  name: 'Lint, types and unit coverage',
  checkSuite: { app: { slug: 'github-actions' }, workflowRun: { databaseId: 101 } },
  status: 'COMPLETED',
  conclusion: 'SUCCESS',
}
const vercel = { context: 'Vercel', state: 'SUCCESS' }
const page = (nodes) => ({ pageInfo: { hasNextPage: false }, nodes })

let pr, checks, run, workflow, log
beforeEach(() => {
  log = `Quality\tChanged line coverage (90%)\t2026-12-28T00:00:00Z   BASE_SHA: ${baseRefOid}\n`
  checks = { state: 'SUCCESS', contexts: page([quality, vercel]) }
  pr = {
    state: 'OPEN',
    isDraft: true,
    author: viewer,
    isCrossRepository: false,
    baseRefName,
    baseRefOid,
    headRefName,
    headRefOid,
    mergeable: 'MERGEABLE',
    reviewThreads: page([{ isResolved: true }]),
    commits: { nodes: [{ commit: { oid: headRefOid, statusCheckRollup: checks } }] },
  }
  workflow = {
    id: 101,
    head_sha: headRefOid,
    run_number: 2,
    conclusion: 'success',
    pull_requests: [
      {
        number: Number(number),
        base: { ref: baseRefName, sha: baseRefOid },
        head: { ref: headRefName, sha: headRefOid },
      },
    ],
  }
  run = vi.fn((command, params) => {
    if (command === 'git') return
    if (params[0] === 'run') return log
    if (params[1] === 'graphql') return JSON.stringify({ data: { viewer, repository: { pullRequest: pr } } })
    return JSON.stringify({ workflow_runs: [{ ...workflow, id: 100, run_number: 1 }, workflow] })
  })
})

it('verifies the exact draft and ancestry for a clean review', () => {
  expect(checkDraft(args, run)).toBeNull()
  expect(run).toHaveBeenNthCalledWith(
    1,
    'gh',
    ['api', 'graphql', '-F', `number=${number}`, '-f', expect.stringContaining('event-scheduler')],
    { encoding: 'utf8' },
  )
  expect(run).toHaveBeenNthCalledWith(4, 'git', ['merge-base', '--is-ancestor', baseRefOid, headRefOid])
})

it.each([[], ['--help', ...args.slice(1)], [...args.slice(0, 4), 'HEAD']].map((input) => [input]))(
  'rejects invalid arguments %j before calling GitHub',
  (input) => {
    expect(() => checkDraft(input, run)).toThrow('Expected PR number')
    expect(run).not.toHaveBeenCalled()
  },
)

it.each([
  { state: 'CLOSED' },
  { isDraft: false },
  { author: { login: 'someone-else' } },
  { isCrossRepository: true },
  { baseRefName: 'other' },
  { headRefName: 'other' },
  { baseRefOid: 'moved' },
  { headRefOid: 'moved' },
  { commits: { nodes: [] } },
  { mergeable: 'UNKNOWN' },
  { mergeable: 'CONFLICTING' },
  { reviewDecision: 'CHANGES_REQUESTED' },
  { reviewThreads: page([{ isResolved: false }]) },
  { reviewThreads: { pageInfo: { hasNextPage: true }, nodes: [] } },
])('blocks a stale, untrusted or unresolved draft %j', (change) => {
  Object.assign(pr, change)
  expect(checkDraft(args, run)).toBeTruthy()
  expect(run).toHaveBeenCalledTimes(1)
})

it.each([
  { state: 'PENDING' },
  { state: 'FAILURE' },
  { contexts: { pageInfo: { hasNextPage: true }, nodes: [quality, vercel] } },
  { contexts: page([quality]) },
  { contexts: page([vercel]) },
  { contexts: page([{ ...quality, checkSuite: null }, vercel]) },
  { contexts: page([{ ...quality, conclusion: 'SKIPPED' }, vercel]) },
  { contexts: page([quality, { ...vercel, state: 'PENDING' }]) },
])('requires complete and successful CI %j', (change) => {
  Object.assign(checks, change)
  expect(checkDraft(args, run)).toBeTruthy()
})

it('selects the latest successful run after a same-head edit', () => {
  const earlier = { ...quality, checkSuite: { ...quality.checkSuite, workflowRun: { databaseId: 100 } } }
  checks.contexts = page([earlier, quality, vercel])
  expect(checkDraft(args, run)).toBeNull()
  workflow.conclusion = null
  expect(checkDraft(args, run)).toBeTruthy()
})

it('rejects a green job from a different PR or stale target', () => {
  const ref = workflow.pull_requests[0]
  ref.base.sha = 'old'
  expect(checkDraft(args, run)).toBeTruthy()
  ref.base.sha = baseRefOid
  ref.number++
  expect(checkDraft(args, run)).toBeTruthy()
})

it('rejects a retargeted PR until the coverage step actually used the new base', () => {
  log = log.replace(baseRefOid, 'c'.repeat(40))
  expect(checkDraft(args, run)).toContain('base commit')
  log = ''
  expect(checkDraft(args, run)).toContain('base commit')
})

it('stops on API errors and a parent outside the reviewed history', () => {
  run.mockReturnValueOnce('{"errors":[{"message":"invalid query"}]}')
  expect(checkDraft(args, run)).toBeTruthy()
  const original = run.getMockImplementation()
  run.mockImplementation((command, params) => {
    if (command !== 'git') return original(command, params)
    throw new Error('not an ancestor')
  })
  expect(() => checkDraft(args, run)).toThrow('not an ancestor')
})
