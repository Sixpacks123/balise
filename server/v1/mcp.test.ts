import { describe, expect, it } from 'vitest'
import { createTestUser, createTestWorkspace, useTestDb } from '../../test/db'
import type { ApiAuth } from '../services/tokens'
import { handleMcpMessage } from './mcp'
import { createProject } from './operations'

const db = useTestDb()

async function setup(scopes: ApiAuth['scopes'] = ['read', 'write']) {
  const owner = await createTestUser(db)
  const workspace = await createTestWorkspace(db, owner.id)
  const auth: ApiAuth = { userId: owner.id, workspaceId: workspace.id, role: 'owner', scopes, agent: null }
  await createProject(db, auth, { key: 'BAL', name: 'Balise', description: '', kind: 'development' })
  return auth
}

function call(auth: ApiAuth, name: string, args: Record<string, unknown> = {}) {
  return handleMcpMessage(db, auth, { jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name, arguments: args } })
}

describe('mcp', () => {
  it('negotiates the protocol and lists tools with JSON schemas', async () => {
    const auth = await setup()

    expect(await handleMcpMessage(db, auth, { jsonrpc: '2.0', id: 1, method: 'initialize', params: { protocolVersion: '2025-03-26' } }))
      .toMatchObject({ id: 1, result: { protocolVersion: '2025-03-26', capabilities: { tools: {}, resources: {} }, serverInfo: { name: 'balise' } } })
    expect(await handleMcpMessage(db, auth, { jsonrpc: '2.0', method: 'notifications/initialized' })).toBeNull()

    const list = await handleMcpMessage(db, auth, { jsonrpc: '2.0', id: 2, method: 'tools/list' })
    const tools = (list as { result: { tools: { name: string, inputSchema: { properties?: object } }[] } }).result.tools
    expect(tools.map(t => t.name)).toContain('create_task')
    expect(tools.find(t => t.name === 'update_task')!.inputSchema.properties).toHaveProperty('ref')
  })

  it('creates, updates and reads a task as compact JSON', async () => {
    const auth = await setup()

    expect(await call(auth, 'create_task', { project: 'BAL', title: 'Write the MCP server', assignee: 'me' })).toMatchObject({ result: { content: [{ type: 'text' }] } })
    await call(auth, 'update_task', { ref: 'BAL-1', status: 'in_review' })
    await call(auth, 'comment_task', { ref: 'BAL-1', body: 'Ready for review' })

    await call(auth, 'create_release', { key: 'BAL', name: 'v1.0.0' })
    await call(auth, 'update_task', { ref: 'BAL-1', releases: ['v1.0.0'] })
    const roadmap = await call(auth, 'get_roadmap', { key: 'BAL' }) as { result: { content: { text: string }[] } }
    expect(JSON.parse(roadmap.result.content[0]!.text)).toMatchObject({ releases: [{ name: 'v1.0.0', total: 1 }] })

    const response = await call(auth, 'get_task', { ref: 'BAL-1' }) as { result: { content: { text: string }[] } }
    expect(JSON.parse(response.result.content[0]!.text)).toMatchObject({ ref: 'BAL-1', status: 'in_review', comments: [{ body: 'Ready for review' }] })

    const deleted = await call(auth, 'delete_task', { ref: 'BAL-1' }) as { result: { content: { text: string }[] } }
    expect(JSON.parse(deleted.result.content[0]!.text)).toEqual({ deleted: 'BAL-1' })
    expect(await call(auth, 'get_task', { ref: 'BAL-1' })).toMatchObject({ result: { isError: true } })
  })

  it('lists tasks as a table on request, JSON by default', async () => {
    const auth = await setup()
    await call(auth, 'create_label', { name: 'bug' })
    await call(auth, 'create_label', { name: 'ui' })
    await call(auth, 'create_task', { project: 'BAL', title: 'Fix the export, then ship', labels: ['bug', 'ui'] })
    await call(auth, 'create_task', { project: 'BAL', title: 'Say "hello"', priority: 'high' })
    await call(auth, 'create_task', { project: 'BAL', title: 'Later' })
    const text = async (args: Record<string, unknown>) => (await call(auth, 'search_tasks', args) as { result: { content: { text: string }[] } }).result.content[0]!.text

    const [header, first, ...rest] = (await text({ format: 'table', fields: ['labels', 'title', 'priority'], limit: 2 })).split('\n')
    expect(header).toBe('ref,title,priority,labels')
    expect(['bug;ui', 'ui;bug'].map(labels => `BAL-1,"Fix the export, then ship",none,${labels}`)).toContain(first)
    expect(rest).toEqual(['BAL-2,"Say \\"hello\\"",high,', 'next: 2'])
    expect((await text({ format: 'table', cursor: '2' })).split('\n')).toEqual([
      'ref,parent,title,status,priority,assignee,due,repeat,labels,milestone,cycle,epic,releases,blockedBy,updated',
      expect.stringMatching(/^BAL-3,,Later,todo,none,,,,,,,,,,\d{4}-/)
    ])
    expect(JSON.parse(await text({ fields: ['title'], limit: 1 }))).toEqual({ tasks: [{ ref: 'BAL-1', title: 'Fix the export, then ship' }], next: '1' })

    await call(auth, 'create_label', { name: 'needs,review' })
    await call(auth, 'update_task', { ref: 'BAL-3', labels: ['needs,review'] })
    expect(JSON.parse(await text({ format: 'table', fields: ['labels'] }))).toMatchObject({ tasks: [{ ref: 'BAL-1' }, { ref: 'BAL-2' }, { ref: 'BAL-3', labels: ['needs,review'] }] })
  })

  it('reports errors as tool results', async () => {
    const auth = await setup(['read'])

    expect(await call(auth, 'create_task', { project: 'BAL', title: 'x' })).toMatchObject({ result: { isError: true, content: [{ text: 'This token lacks the write scope' }] } })
    expect(await call(auth, 'get_task', { ref: 'BAL-404' })).toMatchObject({ result: { isError: true, content: [{ text: 'Task not found' }] } })
    expect(await call(auth, 'get_task', { ref: 'nope' })).toMatchObject({ result: { isError: true, content: [{ text: expect.stringContaining('Invalid arguments') }] } })
    expect(await call(auth, 'drop_database')).toMatchObject({ result: { isError: true, content: [{ text: 'Unknown tool drop_database' }] } })
    expect(await call(auth, 'constructor')).toMatchObject({ result: { isError: true, content: [{ text: 'Unknown tool constructor' }] } })
    expect(await handleMcpMessage(db, auth, { jsonrpc: '2.0', id: 7, method: 'prompts/get', params: { name: 'constructor' } })).toMatchObject({ error: { code: -32602 } })
    expect(await handleMcpMessage(db, auth, { jsonrpc: '2.0', id: 3, method: 'completion/complete' })).toMatchObject({ error: { code: -32601 } })
    expect(await handleMcpMessage(db, auth, { jsonrpc: '2.0', id: 4, method: 'tools/call', params: { arguments: {} } })).toMatchObject({ id: 4, error: { code: -32602 } })
    expect(await handleMcpMessage(db, auth, { id: 5, method: 'ping' })).toMatchObject({ id: null, error: { code: -32600 } })
    expect(await handleMcpMessage(db, auth, { jsonrpc: '2.0', id: 6, method: 'ping' })).toEqual({ jsonrpc: '2.0', id: 6, result: {} })
  })
  it('lists and reads tasks and projects as resources', async () => {
    const auth = await setup()
    await call(auth, 'create_task', { project: 'BAL', title: 'Mine', assignee: 'me' })
    await call(auth, 'create_task', { project: 'BAL', title: 'Unassigned' })
    await call(auth, 'create_release', { key: 'BAL', name: 'v1.0.0' })

    expect(await handleMcpMessage(db, auth, { jsonrpc: '2.0', id: 1, method: 'resources/templates/list' }))
      .toMatchObject({ result: { resourceTemplates: [{ uriTemplate: 'balise://task/{ref}' }, { uriTemplate: 'balise://project/{key}' }] } })
    expect(await handleMcpMessage(db, auth, { jsonrpc: '2.0', id: 2, method: 'resources/list' })).toMatchObject({
      result: { resources: [{ uri: 'balise://project/BAL', name: 'BAL', title: 'Balise' }, { uri: 'balise://task/BAL-1', name: 'BAL-1', title: 'Mine' }] }
    })

    const read = (uri: string) => handleMcpMessage(db, auth, { jsonrpc: '2.0', id: 3, method: 'resources/read', params: { uri } })
    const task = await read('balise://task/bal-2') as { result: { contents: { uri: string, mimeType: string, text: string }[] } }
    expect(task.result.contents[0]).toMatchObject({ uri: 'balise://task/bal-2', mimeType: 'application/json' })
    expect(JSON.parse(task.result.contents[0]!.text)).toMatchObject({ ref: 'BAL-2', title: 'Unassigned', project: { key: 'BAL' } })
    const project = await read('balise://project/BAL') as { result: { contents: { text: string }[] } }
    expect(JSON.parse(project.result.contents[0]!.text)).toMatchObject({ key: 'BAL', name: 'Balise', releases: [{ name: 'v1.0.0' }] })

    expect(await read('balise://task/BAL-404')).toMatchObject({ error: { code: -32002, message: 'Task not found' } })
    expect(await read('balise://project/NOPE')).toMatchObject({ error: { code: -32002, message: 'Project not found' } })
    expect(await read('balise://task/nope')).toMatchObject({ error: { code: -32602, message: expect.stringContaining('Invalid arguments') } })
    expect(await read('https://example.com')).toMatchObject({ error: { code: -32002, message: 'Unknown resource https://example.com' } })
    expect(await handleMcpMessage(db, auth, { jsonrpc: '2.0', id: 4, method: 'resources/read', params: {} })).toMatchObject({ error: { code: -32602 } })
  })

  it('needs the read scope for resources', async () => {
    const auth = await setup(['write'])

    expect(await handleMcpMessage(db, auth, { jsonrpc: '2.0', id: 1, method: 'resources/list' })).toMatchObject({ error: { code: -32602, message: 'This token lacks the read scope' } })
    expect(await handleMcpMessage(db, auth, { jsonrpc: '2.0', id: 2, method: 'resources/read', params: { uri: 'balise://project/BAL' } }))
      .toMatchObject({ error: { code: -32602, message: 'This token lacks the read scope' } })
  })
})
