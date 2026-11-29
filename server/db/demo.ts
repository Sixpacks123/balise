import type { Role } from '#shared/schemas/workspaces'
import type { labelColors, TaskPriority, TaskRecurrence, TaskStatus } from '#shared/schemas/tasks'

export const demoPassword = 'demo1234'

export const demoUsers = {
  demo: { email: 'demo@balise.local', name: 'Demo' },
  alice: { email: 'alice@balise.local', name: 'Alice Moreau' },
  bruno: { email: 'bruno@balise.local', name: 'Bruno Lefèvre' },
  chloe: { email: 'chloe@balise.local', name: 'Chloé Dubois' },
  david: { email: 'david@balise.local', name: 'David Laurent' },
  emma: { email: 'emma@balise.local', name: 'Emma Petit' },
  farid: { email: 'farid@balise.local', name: 'Farid Haddad' },
  gael: { email: 'gael@balise.local', name: 'Gaël Roux' },
  hugo: { email: 'hugo@balise.local', name: 'Hugo Bernard' }
}

export type DemoUser = keyof typeof demoUsers

export type DemoCycle = 'past2' | 'past1' | 'current' | 'next'

// Dates are offsets in days from the day the seed runs, so the demo always looks current.
export const demoCycles: Record<DemoCycle, { start: number, end: number }> = {
  past2: { start: -35, end: -22 },
  past1: { start: -21, end: -8 },
  current: { start: -7, end: 6 },
  next: { start: 7, end: 20 }
}

export type DemoTask = {
  title: string
  status: TaskStatus
  priority: TaskPriority
  assignee?: DemoUser
  labels?: string[]
  due?: number
  milestone?: string
  cycle?: DemoCycle
  releases?: string[]
  recurrence?: TaskRecurrence
  description?: string
  subtasks?: DemoTask[]
  comments?: [DemoUser, string][]
  remindInHours?: number
}

export type DemoProject = {
  key: string
  name: string
  description: string
  archived?: boolean
  milestones: { name: string, description: string, target: number | null, closed?: boolean }[]
  releases: { name: string, description: string, target: number | null, released?: boolean }[]
  cycles: boolean
  tasks: DemoTask[]
}

export type DemoWorkspace = {
  name: string
  members: [DemoUser, Role][]
  labels: [string, typeof labelColors[number]][]
  projects: DemoProject[]
}

export const demoWorkspaces: DemoWorkspace[] = [
  {
    name: 'Acme Software',
    members: [['demo', 'owner'], ['alice', 'admin'], ['bruno', 'member'], ['chloe', 'member'], ['david', 'member'], ['gael', 'viewer']],
    labels: [['bug', 'error'], ['feature', 'info'], ['improvement', 'success'], ['tech-debt', 'warning'], ['design', 'secondary'], ['docs', 'neutral'], ['security', 'primary']],
    projects: [
      {
        key: 'WEB',
        name: 'Web app',
        description: 'Customer dashboard: accounts, projects, billing and team management.',
        cycles: true,
        milestones: [
          { name: 'Private beta', description: 'First 20 customers on the new dashboard.', target: -45, closed: true },
          { name: 'Public launch', description: 'Open sign-ups, marketing site live, support ready.', target: 20 },
          { name: 'Teams & billing', description: 'Shared workspaces, seats and invoices.', target: 75 },
          { name: 'Enterprise', description: 'SSO, audit log and data residency.', target: 140 }
        ],
        releases: [
          { name: 'v0.9.0', description: 'Private beta build.', target: -40, released: true },
          { name: 'v1.0.0', description: 'Public launch.', target: 21 },
          { name: 'v1.1.0', description: 'Teams and seat-based billing.', target: 60 },
          { name: 'v1.2.0', description: 'Invoices and usage reports.', target: 105 }
        ],
        tasks: [
          {
            title: 'Sign-up flow with email verification',
            status: 'done',
            priority: 'high',
            assignee: 'bruno',
            labels: ['feature'],
            milestone: 'Private beta',
            cycle: 'past2',
            releases: ['v0.9.0'],
            comments: [['alice', 'Verification links expire after 24 hours, as agreed with support.'], ['bruno', 'Merged, the template is in the transactional emails repo.']]
          },
          { title: 'Dashboard home with recent projects', status: 'done', priority: 'medium', assignee: 'chloe', labels: ['feature', 'design'], milestone: 'Private beta', cycle: 'past2', releases: ['v0.9.0'] },
          {
            title: 'Fix session lost after password reset',
            status: 'done',
            priority: 'urgent',
            assignee: 'david',
            labels: ['bug', 'security'],
            milestone: 'Private beta',
            cycle: 'past1',
            releases: ['v0.9.0'],
            comments: [['david', 'Root cause: the old session cookie was kept after the reset. We now rotate it.']]
          },
          {
            title: 'Onboarding checklist for new accounts',
            status: 'in_review',
            priority: 'high',
            assignee: 'chloe',
            labels: ['feature', 'design'],
            milestone: 'Public launch',
            cycle: 'current',
            releases: ['v1.0.0'],
            due: 3,
            description: 'Three steps: create a project, invite a teammate, connect GitLab. Dismissable once done.',
            comments: [['demo', 'Can we track completion in the activity log?'], ['chloe', 'Yes, each step logs an event. PR is up for review.']],
            subtasks: [
              { title: 'Design the checklist card', status: 'done', priority: 'medium', assignee: 'chloe', labels: ['design'] },
              { title: 'Persist dismissed state per user', status: 'done', priority: 'low', assignee: 'bruno' },
              { title: 'Copy review with marketing', status: 'in_progress', priority: 'low', assignee: 'demo', due: 2 }
            ]
          },
          {
            title: 'Pricing page with plan comparison',
            status: 'in_progress',
            priority: 'high',
            assignee: 'alice',
            labels: ['feature'],
            milestone: 'Public launch',
            cycle: 'current',
            releases: ['v1.0.0'],
            due: 5,
            remindInHours: 20
          },
          {
            title: 'Dark mode flickers on first load',
            status: 'todo',
            priority: 'medium',
            assignee: 'bruno',
            labels: ['bug'],
            milestone: 'Public launch',
            cycle: 'current',
            releases: ['v1.0.0'],
            due: 1,
            comments: [['alice', 'Seen on Safari 18 and Firefox, not on Chrome.']]
          },
          {
            title: 'Accessibility audit before launch',
            status: 'todo',
            priority: 'high',
            assignee: 'demo',
            labels: ['improvement'],
            milestone: 'Public launch',
            cycle: 'current',
            releases: ['v1.0.0'],
            due: 10,
            remindInHours: 48,
            subtasks: [
              { title: 'Keyboard navigation on the board', status: 'todo', priority: 'medium', assignee: 'chloe' },
              { title: 'Contrast of status badges', status: 'in_progress', priority: 'low', assignee: 'chloe' },
              { title: 'Screen reader labels on icon buttons', status: 'todo', priority: 'medium', assignee: 'bruno' }
            ]
          },
          { title: 'Error pages (404, 500) in the brand style', status: 'in_progress', priority: 'low', assignee: 'chloe', labels: ['design'], milestone: 'Public launch', cycle: 'current', releases: ['v1.0.0'] },
          {
            title: 'Rate limit the login endpoint',
            status: 'in_review',
            priority: 'urgent',
            assignee: 'david',
            labels: ['security'],
            milestone: 'Public launch',
            cycle: 'current',
            releases: ['v1.0.0'],
            due: -1,
            comments: [['alice', 'Overdue, it blocks the launch checklist.'], ['david', 'Ready for review, 10 attempts per minute per IP.']]
          },
          { title: 'Team workspaces: invite by email', status: 'todo', priority: 'high', assignee: 'bruno', labels: ['feature'], milestone: 'Teams & billing', cycle: 'next', releases: ['v1.1.0'], due: 25 },
          { title: 'Seat-based billing with Stripe', status: 'backlog', priority: 'high', assignee: 'alice', labels: ['feature'], milestone: 'Teams & billing', releases: ['v1.1.0'], due: 55 },
          { title: 'Role management screen', status: 'todo', priority: 'medium', assignee: 'chloe', labels: ['feature', 'design'], milestone: 'Teams & billing', cycle: 'next', releases: ['v1.1.0'] },
          { title: 'Downloadable PDF invoices', status: 'backlog', priority: 'medium', labels: ['feature'], milestone: 'Teams & billing', releases: ['v1.2.0'] },
          { title: 'Usage report per project', status: 'backlog', priority: 'low', labels: ['feature'], milestone: 'Teams & billing', releases: ['v1.2.0'] },
          { title: 'SAML single sign-on', status: 'backlog', priority: 'medium', labels: ['feature', 'security'], milestone: 'Enterprise' },
          { title: 'Audit log export', status: 'backlog', priority: 'low', labels: ['feature'], milestone: 'Enterprise' },
          { title: 'Migrate date handling to Temporal', status: 'backlog', priority: 'low', labels: ['tech-debt'] },
          { title: 'Remove the legacy settings page', status: 'canceled', priority: 'low', assignee: 'bruno', labels: ['tech-debt'], comments: [['demo', 'Dropped: the new settings shipped with v0.9.0 and nobody uses the old one.']] },
          { title: 'Weekly dependency updates', status: 'todo', priority: 'medium', assignee: 'david', labels: ['tech-debt'], recurrence: 'weekly', due: 2 },
          { title: 'Monthly security review', status: 'todo', priority: 'high', assignee: 'alice', labels: ['security'], recurrence: 'monthly', due: 12 }
        ]
      },
      {
        key: 'API',
        name: 'Public API',
        description: 'REST API and webhooks used by customers and integrations.',
        cycles: true,
        milestones: [
          { name: 'v1 contract frozen', description: 'No breaking change after this point.', target: -12, closed: true },
          { name: 'Webhooks', description: 'Signed webhooks with retries and a delivery log.', target: 35 },
          { name: 'Official SDKs', description: 'TypeScript and Python clients generated from OpenAPI.', target: 100 }
        ],
        releases: [
          { name: 'api-2026.10', description: 'First public version.', target: -30, released: true },
          { name: 'api-2026.12', description: 'Webhooks and pagination cursors.', target: 25 },
          { name: 'api-2027.02', description: 'SDKs and bulk endpoints.', target: 85 }
        ],
        tasks: [
          { title: 'OpenAPI spec generated from Zod schemas', status: 'done', priority: 'high', assignee: 'david', labels: ['docs'], milestone: 'v1 contract frozen', cycle: 'past2', releases: ['api-2026.10'] },
          { title: 'API tokens with read and write scopes', status: 'done', priority: 'urgent', assignee: 'alice', labels: ['security', 'feature'], milestone: 'v1 contract frozen', cycle: 'past1', releases: ['api-2026.10'] },
          { title: 'Consistent error format', status: 'done', priority: 'medium', assignee: 'david', labels: ['improvement'], milestone: 'v1 contract frozen', cycle: 'past1', releases: ['api-2026.10'] },
          {
            title: 'Cursor pagination on list endpoints',
            status: 'in_progress',
            priority: 'high',
            assignee: 'david',
            labels: ['feature'],
            milestone: 'Webhooks',
            cycle: 'current',
            releases: ['api-2026.12'],
            due: 4,
            comments: [['bruno', 'Keep offset pagination as a fallback for one release?'], ['david', 'Yes, deprecated in the spec, removed in api-2027.02.']]
          },
          {
            title: 'Signed webhook deliveries',
            status: 'todo',
            priority: 'high',
            assignee: 'alice',
            labels: ['feature', 'security'],
            milestone: 'Webhooks',
            cycle: 'current',
            releases: ['api-2026.12'],
            due: 9,
            subtasks: [
              { title: 'HMAC signature header', status: 'in_progress', priority: 'high', assignee: 'alice' },
              { title: 'Retry with exponential backoff', status: 'todo', priority: 'medium', assignee: 'david' },
              { title: 'Delivery log in the dashboard', status: 'todo', priority: 'medium', assignee: 'chloe' }
            ]
          },
          { title: '500 on task search with an empty query', status: 'in_review', priority: 'urgent', assignee: 'bruno', labels: ['bug'], cycle: 'current', releases: ['api-2026.12'], due: 0 },
          { title: 'Document rate limits', status: 'todo', priority: 'low', assignee: 'demo', labels: ['docs'], milestone: 'Webhooks', cycle: 'next', remindInHours: 72 },
          { title: 'TypeScript SDK', status: 'backlog', priority: 'medium', labels: ['feature'], milestone: 'Official SDKs', releases: ['api-2027.02'] },
          { title: 'Python SDK', status: 'backlog', priority: 'low', labels: ['feature'], milestone: 'Official SDKs', releases: ['api-2027.02'] },
          { title: 'Bulk update endpoint for tasks', status: 'backlog', priority: 'medium', labels: ['feature'], releases: ['api-2027.02'] },
          { title: 'Drop the v0 endpoints', status: 'done', priority: 'medium', assignee: 'david', labels: ['tech-debt'], cycle: 'past1' },
          { title: 'Monthly API changelog post', status: 'done', priority: 'low', assignee: 'demo', labels: ['docs'], cycle: 'past1', recurrence: 'monthly', due: -10 }
        ]
      },
      {
        key: 'MOB',
        name: 'Mobile app',
        description: 'iOS and Android app for reviewing tasks on the go.',
        cycles: false,
        milestones: [
          { name: 'Prototype', description: 'Clickable prototype tested with five users.', target: -30, closed: true },
          { name: 'TestFlight beta', description: 'Internal beta for the whole team.', target: 30 },
          { name: 'Store release', description: 'App Store and Play Store.', target: 90 }
        ],
        releases: [
          { name: '0.1.0', description: 'Prototype build.', target: -28, released: true },
          { name: '0.2.0', description: 'Beta with notifications.', target: 30 },
          { name: '1.0.0', description: 'Store release.', target: 90 }
        ],
        tasks: [
          { title: 'Prototype interviews with five users', status: 'done', priority: 'high', assignee: 'chloe', labels: ['design'], milestone: 'Prototype', releases: ['0.1.0'] },
          { title: 'Sign in with an API token', status: 'done', priority: 'high', assignee: 'bruno', labels: ['feature'], milestone: 'Prototype', releases: ['0.1.0'] },
          {
            title: 'Push notifications for mentions',
            status: 'in_progress',
            priority: 'medium',
            assignee: 'bruno',
            labels: ['feature'],
            milestone: 'TestFlight beta',
            releases: ['0.2.0'],
            due: 14,
            comments: [['chloe', 'Mockups for the notification settings are in the design file.']]
          },
          { title: 'Offline cache for my tasks', status: 'todo', priority: 'medium', assignee: 'david', labels: ['feature'], milestone: 'TestFlight beta', releases: ['0.2.0'], due: 24 },
          { title: 'Crash when rotating the task detail', status: 'todo', priority: 'high', assignee: 'bruno', labels: ['bug'], milestone: 'TestFlight beta', releases: ['0.2.0'], due: 6 },
          { title: 'App Store screenshots', status: 'backlog', priority: 'low', assignee: 'chloe', labels: ['design'], milestone: 'Store release', releases: ['1.0.0'] },
          { title: 'Privacy policy for the stores', status: 'backlog', priority: 'medium', assignee: 'demo', labels: ['docs'], milestone: 'Store release', releases: ['1.0.0'], due: 70 }
        ]
      },
      {
        key: 'LEG',
        name: 'Legacy site',
        description: 'Former PHP site, kept read-only until the redirects are verified.',
        archived: true,
        cycles: false,
        milestones: [],
        releases: [],
        tasks: [
          { title: 'Redirect old URLs to the new dashboard', status: 'done', priority: 'high', assignee: 'david' },
          { title: 'Export old customer data', status: 'done', priority: 'medium', assignee: 'alice' },
          { title: 'Shut down the old server', status: 'canceled', priority: 'low' }
        ]
      }
    ]
  },
  {
    name: 'Northwind Studio',
    members: [['emma', 'owner'], ['demo', 'admin'], ['farid', 'member'], ['chloe', 'member'], ['hugo', 'member'], ['alice', 'viewer']],
    labels: [['bug', 'error'], ['feature', 'info'], ['content', 'secondary'], ['seo', 'success'], ['infra', 'warning'], ['client', 'primary'], ['ops', 'neutral']],
    projects: [
      {
        key: 'SITE',
        name: 'Marketing site',
        description: 'Redesign of the studio website: new brand, case studies and blog.',
        cycles: true,
        milestones: [
          { name: 'Brand refresh', description: 'Logo, palette and typography approved.', target: -50, closed: true },
          { name: 'New homepage', description: 'Homepage and services pages online.', target: 10 },
          { name: 'Case studies', description: 'Six case studies with client approval.', target: 45 },
          { name: 'Blog relaunch', description: 'Blog migrated with an editorial calendar.', target: 80 }
        ],
        releases: [
          { name: '2026.10', description: 'Brand refresh live.', target: -45, released: true },
          { name: '2026.12', description: 'New homepage.', target: 12 },
          { name: '2027.01', description: 'Case studies.', target: 45 },
          { name: '2027.03', description: 'Blog.', target: 85 }
        ],
        tasks: [
          { title: 'Logo and brand guidelines', status: 'done', priority: 'high', assignee: 'chloe', labels: ['content'], milestone: 'Brand refresh', cycle: 'past2', releases: ['2026.10'] },
          {
            title: 'Homepage hero and services sections',
            status: 'in_review',
            priority: 'high',
            assignee: 'chloe',
            labels: ['feature'],
            milestone: 'New homepage',
            cycle: 'current',
            releases: ['2026.12'],
            due: 2,
            comments: [['emma', 'Love the new hero. Can we try a shorter headline?'], ['chloe', 'Two variants in the preview link, pick one.'], ['demo', 'Variant B, it reads better on mobile.']]
          },
          {
            title: 'Contact form spam protection',
            status: 'in_progress',
            priority: 'medium',
            assignee: 'farid',
            labels: ['bug'],
            milestone: 'New homepage',
            cycle: 'current',
            releases: ['2026.12'],
            due: 4,
            remindInHours: 6
          },
          {
            title: 'SEO metadata and sitemap',
            status: 'todo',
            priority: 'medium',
            assignee: 'hugo',
            labels: ['seo'],
            milestone: 'New homepage',
            cycle: 'current',
            releases: ['2026.12'],
            due: 8,
            subtasks: [
              { title: 'Open Graph images', status: 'todo', priority: 'low', assignee: 'chloe' },
              { title: 'Canonical URLs on paginated pages', status: 'todo', priority: 'medium', assignee: 'hugo' },
              { title: 'Submit sitemap to search consoles', status: 'backlog', priority: 'low', assignee: 'hugo' }
            ]
          },
          { title: 'Lighthouse score above 90 on mobile', status: 'todo', priority: 'high', assignee: 'farid', labels: ['seo'], milestone: 'New homepage', cycle: 'next', releases: ['2026.12'], due: 11 },
          { title: 'Case study: Lumen bank app', status: 'in_progress', priority: 'medium', assignee: 'demo', labels: ['content', 'client'], milestone: 'Case studies', cycle: 'current', releases: ['2027.01'], due: 18, comments: [['emma', 'Lumen approved the figures, we can publish them.']] },
          { title: 'Case study: Orbit logistics', status: 'todo', priority: 'medium', assignee: 'hugo', labels: ['content', 'client'], milestone: 'Case studies', cycle: 'next', releases: ['2027.01'], due: 30 },
          { title: 'Case study template', status: 'done', priority: 'low', assignee: 'chloe', labels: ['content'], milestone: 'Case studies', cycle: 'past1', releases: ['2027.01'] },
          { title: 'Migrate blog posts from the old CMS', status: 'backlog', priority: 'medium', assignee: 'farid', labels: ['content'], milestone: 'Blog relaunch', releases: ['2027.03'] },
          { title: 'Editorial calendar for Q1', status: 'backlog', priority: 'low', assignee: 'emma', labels: ['content'], milestone: 'Blog relaunch', releases: ['2027.03'] },
          { title: 'Newsletter sign-up block', status: 'backlog', priority: 'low', labels: ['feature'], milestone: 'Blog relaunch' },
          { title: 'Broken links report', status: 'todo', priority: 'low', assignee: 'hugo', labels: ['seo'], recurrence: 'weekly', due: 3 }
        ]
      },
      {
        key: 'OPS',
        name: 'Infrastructure',
        description: 'Hosting, backups, monitoring and on-call for client projects.',
        cycles: true,
        milestones: [
          { name: 'Kubernetes migration', description: 'All client sites on the new cluster.', target: -5, closed: true },
          { name: 'Observability', description: 'Logs, metrics and alerts in one place.', target: 40 },
          { name: 'Disaster recovery', description: 'Tested restore in under one hour.', target: 120 }
        ],
        releases: [
          { name: 'infra-q4', description: 'Cluster migration.', target: -5, released: true },
          { name: 'infra-q1', description: 'Monitoring stack.', target: 40 }
        ],
        tasks: [
          { title: 'Move client sites to the new cluster', status: 'done', priority: 'urgent', assignee: 'farid', labels: ['infra'], milestone: 'Kubernetes migration', cycle: 'past1', releases: ['infra-q4'] },
          {
            title: 'Certificate renewal failed on staging',
            status: 'done',
            priority: 'urgent',
            assignee: 'farid',
            labels: ['bug', 'infra'],
            cycle: 'current',
            comments: [['farid', 'DNS challenge token was expired. Renewed and added an alert.'], ['emma', 'Thanks, please add it to the runbook.']]
          },
          {
            title: 'Centralised logs with retention',
            status: 'in_progress',
            priority: 'high',
            assignee: 'farid',
            labels: ['infra'],
            milestone: 'Observability',
            cycle: 'current',
            releases: ['infra-q1'],
            due: 7,
            subtasks: [
              { title: 'Ship container logs', status: 'done', priority: 'high', assignee: 'farid' },
              { title: '30-day retention policy', status: 'in_progress', priority: 'medium', assignee: 'farid' },
              { title: 'Saved searches for common incidents', status: 'todo', priority: 'low', assignee: 'demo' }
            ]
          },
          { title: 'Uptime alerts to the on-call phone', status: 'todo', priority: 'high', assignee: 'demo', labels: ['ops'], milestone: 'Observability', cycle: 'next', releases: ['infra-q1'], due: 15 },
          { title: 'Dashboard per client project', status: 'backlog', priority: 'medium', assignee: 'hugo', labels: ['infra', 'client'], milestone: 'Observability', releases: ['infra-q1'] },
          { title: 'Restore drill from off-site backups', status: 'backlog', priority: 'high', assignee: 'farid', labels: ['ops'], milestone: 'Disaster recovery', due: 110 },
          { title: 'Daily backup check', status: 'todo', priority: 'medium', assignee: 'farid', labels: ['ops'], recurrence: 'daily', due: 0 },
          { title: 'Monthly cost review', status: 'done', priority: 'low', assignee: 'emma', labels: ['ops'], cycle: 'past1', recurrence: 'monthly', due: -3 }
        ]
      },
      {
        key: 'CRM',
        name: 'Client portal',
        description: 'Portal where clients follow their projects, invoices and support requests.',
        cycles: false,
        milestones: [
          { name: 'Discovery', description: 'Interviews with four clients and scope agreed.', target: -20, closed: true },
          { name: 'MVP', description: 'Project status and invoices for pilot clients.', target: 60 },
          { name: 'Support requests', description: 'Clients open and follow support tickets.', target: 130 }
        ],
        releases: [
          { name: 'portal-0.1', description: 'Pilot for two clients.', target: 60 },
          { name: 'portal-0.2', description: 'Support requests.', target: 130 }
        ],
        tasks: [
          { title: 'Client interviews summary', status: 'done', priority: 'high', assignee: 'emma', labels: ['client'], milestone: 'Discovery', comments: [['emma', 'Invoices and project status come up in every interview.']] },
          { title: 'Wireframes for the project page', status: 'in_progress', priority: 'medium', assignee: 'chloe', milestone: 'MVP', releases: ['portal-0.1'], due: 9 },
          { title: 'Client login with magic link', status: 'todo', priority: 'high', assignee: 'hugo', labels: ['feature'], milestone: 'MVP', releases: ['portal-0.1'], due: 35 },
          { title: 'Invoice list synced from accounting', status: 'backlog', priority: 'medium', assignee: 'farid', labels: ['feature'], milestone: 'MVP', releases: ['portal-0.1'] },
          { title: 'Support ticket form', status: 'backlog', priority: 'medium', labels: ['feature'], milestone: 'Support requests', releases: ['portal-0.2'] },
          { title: 'Email notifications on ticket replies', status: 'backlog', priority: 'low', labels: ['feature'], milestone: 'Support requests', releases: ['portal-0.2'] }
        ]
      }
    ]
  }
]

export const demoSavedFilters: { name: string, shared?: boolean, display?: 'board', assignee?: DemoUser, status?: TaskStatus[], label?: string, cycle?: DemoCycle }[] = [
  { name: 'My open tasks', assignee: 'demo', status: ['todo', 'in_progress', 'in_review'] },
  { name: 'Bugs to triage', shared: true, label: 'bug', status: ['backlog', 'todo'] },
  { name: 'Current cycle', shared: true, display: 'board', cycle: 'current' }
]
