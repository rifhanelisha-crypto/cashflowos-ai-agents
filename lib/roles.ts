// Who can see and do what. Safe to import anywhere (no secrets in here).
// To change a role's tabs, edit ROLE_TABS below — the sidebar, phone menu and
// page guard all read from this one list.

export const ROLES = ['owner', 'manager', 'accounts', 'staff', 'viewer'] as const
export type Role = (typeof ROLES)[number]

export const ROLE_LABEL: Record<Role, string> = {
  owner: 'Owner',
  manager: 'Manager',
  accounts: 'Accounts',
  staff: 'Staff',
  viewer: 'Viewer',
}

export const ROLE_HINT: Record<Role, string> = {
  owner: 'Everything, including Admin',
  manager: 'Everything except Admin · can approve money',
  accounts: 'Dashboard, Cash In, Cash Out, Inventory, Vault',
  staff: 'Latex form, Leads, Customers, Content, Tasks',
  viewer: 'Latex, Leads, Customers, Content, Tasks, AI Employees · look only',
}

const ALL_TABS = ['/', '/cash-in', '/cash-out', '/inventory', '/latex', '/leads', '/customers', '/content', '/tasks', '/approvals', '/employees', '/vault']

export const ROLE_TABS: Record<Role, string[]> = {
  owner: [...ALL_TABS, '/admin'],
  manager: ALL_TABS,
  accounts: ['/', '/cash-in', '/cash-out', '/inventory', '/vault'],
  staff: ['/latex', '/leads', '/customers', '/content', '/tasks'],
  viewer: ['/latex', '/leads', '/customers', '/content', '/tasks', '/employees'],
}

// The tab a path belongs to: "/admin/x" → "/admin", "/" stays "/".
const tabOf = (path: string) => (path === '/' ? '/' : '/' + (path.split('/')[1] ?? ''))

export const canSee = (role: Role, path: string) => ROLE_TABS[role].includes(tabOf(path))
export const firstTab = (role: Role) => ROLE_TABS[role][0]
export const canApprove = (role: Role) => role === 'owner' || role === 'manager'
export const canEdit = (role: Role) => role !== 'viewer'
export const canDelete = (role: Role) => role === 'owner' || role === 'manager'
export const isAdmin = (role: Role) => role === 'owner'
