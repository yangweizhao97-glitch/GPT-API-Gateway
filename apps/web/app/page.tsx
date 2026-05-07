'use client';

import {
  Activity,
  AlertTriangle,
  BadgeDollarSign,
  BarChart3,
  BookOpen,
  Cable,
  CalendarDays,
  CheckCircle2,
  CheckSquare,
  ChevronLeft,
  ChevronRight,
  Copy,
  CreditCard,
  Languages,
  MonitorDot,
  Moon,
  Ban,
  Info,
  Pencil,
  Search,
  Terminal,
  Trash2,
  Upload,
  Gauge,
  KeyRound,
  LogOut,
  Plus,
  RefreshCw,
  ServerCog,
  Shield,
  Square,
  Sun,
  UserRound,
  Wallet,
  X,
  XCircle,
} from 'lucide-react';
import { FormEvent, useEffect, useMemo, useState } from 'react';
import { api, setToken } from '../lib/api';

const userTabs = [
  { id: 'dashboard', label: '仪表盘', icon: Gauge },
  { id: 'keys', label: 'API 密钥', icon: KeyRound },
  { id: 'usage', label: '使用记录', icon: Activity },
  { id: 'channels', label: '渠道状态', icon: MonitorDot },
  { id: 'subscriptions', label: '我的订阅', icon: CreditCard },
  { id: 'redeem', label: '充值 / 兑换', icon: Wallet },
  { id: 'profile', label: '个人资料', icon: UserRound },
  { id: 'models', label: '可用模型', icon: ServerCog },
];

export default function Home() {
  const [session, setSession] = useState<any>(null);
  const [dark, setDark] = useState(false);

  useEffect(() => {
    api('/api/auth/me')
      .then((user) => setSession({ user }))
      .catch(() => setSession(null));
  }, []);

  useEffect(() => {
    document.documentElement.classList.toggle('dark', dark);
  }, [dark]);

  if (!session) {
    return (
      <>
        <GlobalFeedback />
        <AuthScreen onLogin={setSession} />
      </>
    );
  }
  if (session.user?.role === 'ADMIN') {
    return (
      <>
        <GlobalFeedback />
        <AdminShell session={session} setSession={setSession} dark={dark} setDark={setDark} />
      </>
    );
  }

  return (
    <>
      <GlobalFeedback />
      <UserShell session={session} setSession={setSession} dark={dark} setDark={setDark} />
    </>
  );
}

type ToastType = 'success' | 'error' | 'info';

function showToast(message: string, type: ToastType = 'info', description = '') {
  if (typeof window === 'undefined') return;
  window.dispatchEvent(new CustomEvent('app-toast', { detail: { message, type, description } }));
}

function confirmAction(options: { title: string; description?: string; confirmText?: string; cancelText?: string; danger?: boolean }) {
  if (typeof window === 'undefined') return Promise.resolve(false);
  return new Promise<boolean>((resolve) => {
    window.dispatchEvent(new CustomEvent('app-confirm', { detail: { ...options, resolve } }));
  });
}

function GlobalFeedback() {
  const [toasts, setToasts] = useState<Array<{ id: number; message: string; description?: string; type: ToastType }>>([]);
  const [confirm, setConfirm] = useState<any>(null);

  useEffect(() => {
    function onToast(event: Event) {
      const detail = (event as CustomEvent).detail ?? {};
      const id = Date.now() + Math.random();
      setToasts((items) => [...items, { id, message: detail.message, description: detail.description, type: detail.type ?? 'info' }]);
      window.setTimeout(() => setToasts((items) => items.filter((item) => item.id !== id)), 3600);
    }
    function onConfirm(event: Event) {
      setConfirm((event as CustomEvent).detail);
    }
    window.addEventListener('app-toast', onToast);
    window.addEventListener('app-confirm', onConfirm);
    return () => {
      window.removeEventListener('app-toast', onToast);
      window.removeEventListener('app-confirm', onConfirm);
    };
  }, []);

  function closeConfirm(result: boolean) {
    confirm?.resolve?.(result);
    setConfirm(null);
  }

  return (
    <>
      <div className="toast-host">
        {toasts.map((toast) => {
          const Icon = toast.type === 'success' ? CheckCircle2 : toast.type === 'error' ? XCircle : Info;
          return (
            <div className={`toast toast-${toast.type}`} key={toast.id}>
              <Icon size={18} />
              <div className="min-w-0">
                <div className="text-sm font-semibold">{toast.message}</div>
                {toast.description && <div className="mt-1 text-xs muted">{toast.description}</div>}
              </div>
              <button className="toast-close" onClick={() => setToasts((items) => items.filter((item) => item.id !== toast.id))}>
                <X size={14} />
              </button>
            </div>
          );
        })}
      </div>
      {confirm && (
        <div className="dialog-backdrop fixed inset-0 z-[80] grid place-items-center bg-black/45 p-4">
          <div className="dialog-panel w-full max-w-md overflow-hidden rounded-lg bg-[var(--panel)] text-[var(--text)] shadow-[var(--shadow)]">
            <div className="flex items-start gap-3 px-6 py-5">
              <div className={`confirm-icon ${confirm.danger ? 'danger' : ''}`}>
                <AlertTriangle size={20} />
              </div>
              <div>
                <h2 className="text-lg font-bold">{confirm.title}</h2>
                {confirm.description && <p className="mt-2 text-sm muted">{confirm.description}</p>}
              </div>
            </div>
            <div className="flex justify-end gap-3 border-t px-6 py-4" style={{ borderColor: 'var(--line)' }}>
              <button className="btn" onClick={() => closeConfirm(false)}>{confirm.cancelText ?? '取消'}</button>
              <button className={`btn ${confirm.danger ? 'btn-danger' : 'btn-primary'}`} onClick={() => closeConfirm(true)}>
                {confirm.confirmText ?? '确认'}
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}

function UserShell({ session, setSession, dark, setDark }: { session: any; setSession: (value: any) => void; dark: boolean; setDark: (value: boolean | ((value: boolean) => boolean)) => void }) {
  const [active, setActive] = useState('dashboard');
  const [collapsed, setCollapsed] = useState(false);
  return (
    <main className="min-h-screen">
      <header className="flex h-14 items-center justify-between border-b px-5" style={{ borderColor: 'var(--line)' }}>
        <div className="flex items-center gap-3">
          <Cable size={22} color="var(--brand)" />
          <div className={collapsed ? 'hidden' : ''}>
            <div className="text-sm font-bold">GPT API 中转站</div>
            <div className="text-xs muted">OpenAI-Compatible Gateway</div>
          </div>
        </div>
        <div className="flex items-center gap-3 text-sm">
          <button className="btn" onClick={() => window.open('/多模型_api_中转站项目需求框架_v_0.md', '_blank')} title="文档">
            <BookOpen size={16} />文档
          </button>
          <button className="btn" title="语言">
            <Languages size={16} />ZH
          </button>
          <button className="btn" onClick={() => setDark((value) => !value)} title="深色模式">
            {dark ? <Moon size={16} /> : <Sun size={16} />}
          </button>
          <button className="btn" onClick={() => setActive('redeem')} title="充值商城">
            {money(session.user?.balance)}
          </button>
          <button className="btn" onClick={() => setCollapsed((value) => !value)}>
            {collapsed ? '展开' : '收起'}
          </button>
          <span className="muted">{session.user?.name ?? session.user?.email}</span>
          <button
            className="btn"
            title="退出登录"
            onClick={() => {
              setToken(null);
              setSession(null);
            }}
          >
            <LogOut size={16} />
          </button>
        </div>
      </header>

      <div className={`grid min-h-[calc(100vh-56px)] ${collapsed ? 'grid-cols-[72px_1fr]' : 'grid-cols-[220px_1fr]'}`}>
        <nav className="border-r p-3" style={{ borderColor: 'var(--line)' }}>
          {userTabs
            .map((tab) => {
              const Icon = tab.icon;
              return (
                <button
                  key={tab.id}
                  className={`apple-nav-item mb-1 flex h-10 w-full items-center gap-3 px-3 text-left text-sm ${
                    active === tab.id ? 'apple-nav-item-active' : ''
                  }`}
                  onClick={() => setActive(tab.id)}
                  title={tab.label}
                >
                  <Icon size={17} />
                  {!collapsed && tab.label}
                </button>
              );
            })}
        </nav>

        <section className="p-5">
          {active === 'dashboard' && <Dashboard />}
          {active === 'keys' && <ApiKeys />}
          {active === 'models' && <Models />}
          {active === 'usage' && <Usage />}
          {active === 'channels' && <ChannelStatus />}
          {active === 'subscriptions' && <Subscriptions />}
          {active === 'redeem' && <WalletView />}
          {active === 'profile' && <Profile session={session} setSession={setSession} />}
        </section>
      </div>
    </main>
  );
}

function AdminShell({ session, setSession, dark, setDark }: { session: any; setSession: (value: any) => void; dark: boolean; setDark: (value: boolean | ((value: boolean) => boolean)) => void }) {
  const [active, setActive] = useState('overview');
  const adminTabs = [
    { id: 'overview', label: '系统总览', icon: Gauge },
    { id: 'users', label: '用户管理', icon: UserRound },
    { id: 'upstream', label: '上游 Key 池', icon: KeyRound },
    { id: 'models', label: '渠道与模型', icon: ServerCog },
    { id: 'usage', label: '使用日志', icon: Activity },
    { id: 'audit', label: '审计日志', icon: Shield },
    { id: 'settings', label: '系统设置', icon: MonitorDot },
  ];
  return (
    <main className="min-h-screen">
      <header className="flex h-14 items-center justify-between border-b px-5" style={{ borderColor: 'var(--line)' }}>
        <div className="flex items-center gap-3">
          <Shield size={22} color="var(--brand)" />
          <div>
            <div className="text-sm font-bold">管理控制台</div>
            <div className="text-xs muted">Gateway Administration</div>
          </div>
        </div>
        <div className="flex items-center gap-3 text-sm">
          <button className="btn" onClick={() => window.open('/2026-04-29_ChatGPT上游Key池核心需求.md', '_blank')} title="需求文档">
            <BookOpen size={16} />需求
          </button>
          <button className="btn" onClick={() => setDark((value) => !value)} title="深色模式">
            {dark ? <Moon size={16} /> : <Sun size={16} />}
          </button>
          <span className="muted">{session.user?.name ?? session.user?.email}</span>
          <button
            className="btn"
            title="退出登录"
            onClick={() => {
              setToken(null);
              setSession(null);
            }}
          >
            <LogOut size={16} />
          </button>
        </div>
      </header>
      <div className="grid min-h-[calc(100vh-56px)] grid-cols-[220px_1fr]">
        <aside className="border-r p-3" style={{ borderColor: 'var(--line)' }}>
          {adminTabs.map(({ id, label, icon: Icon }) => (
            <button
              key={id}
              className={`apple-nav-item mb-1 flex h-10 w-full items-center gap-3 px-3 text-left text-sm ${
                active === id ? 'apple-nav-item-active' : ''
              }`}
              onClick={() => setActive(id)}
            >
              <Icon size={17} />
              {label}
            </button>
          ))}
        </aside>
        <section className="p-5">
          <Admin section={active} />
        </section>
      </div>
    </main>
  );
}

function AuthScreen({ onLogin }: { onLogin: (session: any) => void }) {
  const [mode, setMode] = useState<'login' | 'register'>('login');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  async function submit(event: FormEvent) {
    event.preventDefault();
    setError('');
    setNotice('');
    try {
      const session = await api(mode === 'login' ? '/api/auth/login' : '/api/auth/register', {
        method: 'POST',
        body: JSON.stringify({ email, password }),
      });
      if (mode === 'register') {
        setEmail('');
        setPassword('');
        setMode('login');
        setNotice('注册成功，请重新输入账号密码登录。');
        return;
      }
      setToken(session.accessToken);
      onLogin(session);
    } catch (err: any) {
      setError(err.message);
    }
  }

  return (
    <main className="auth-screen grid min-h-screen place-items-center px-4">
      <form className="auth-card w-full max-w-md p-6" onSubmit={submit}>
        <div className="mb-6 flex items-center gap-3">
          <Cable color="var(--brand)" />
          <div>
            <h1 className="m-0 text-xl font-bold">GPT API 中转站</h1>
            <p className="m-0 text-sm muted">首次注册用户自动成为超级管理员</p>
          </div>
        </div>
        <label className="mb-3 block text-sm">
          邮箱
          <input className="input mt-1" autoComplete="email" value={email} onChange={(event) => setEmail(event.target.value)} />
        </label>
        <label className="mb-4 block text-sm">
          密码
          <input className="input mt-1" autoComplete={mode === 'login' ? 'current-password' : 'new-password'} type="password" value={password} onChange={(event) => setPassword(event.target.value)} />
        </label>
        {notice && <div className="mb-3 text-sm text-[var(--success)]">{notice}</div>}
        {error && <div className="mb-3 text-sm text-red-400">{error}</div>}
        <div className="flex gap-2">
          <button className="btn btn-primary flex-1" type="submit">
            {mode === 'login' ? '登录' : '注册'}
          </button>
          <button className="btn" type="button" onClick={() => setMode(mode === 'login' ? 'register' : 'login')}>
            {mode === 'login' ? '去注册' : '去登录'}
          </button>
        </div>
      </form>
    </main>
  );
}

function Dashboard() {
  const { data, reload } = useLoad('/api/dashboard');
  const stats = [
    ['余额', money(data?.balance)],
    ['API Key', data?.apiKeyCount ?? 0],
    ['今日请求', data?.todayRequests ?? 0],
    ['今日 Token', data?.todayTokens ?? 0],
  ];
  return (
    <View title="仪表盘" onReload={reload}>
      <div className="grid grid-cols-4 gap-3">
        {stats.map(([label, value]) => (
          <div className="panel p-4" key={label}>
            <div className="text-sm muted">{label}</div>
            <div className="mt-2 text-2xl font-bold">{value}</div>
          </div>
        ))}
      </div>
      <DataTable title="最近使用记录" rows={data?.recentUsage ?? []} columns={['modelName', 'totalTokens', 'amount', 'status', 'createdAt']} />
    </View>
  );
}

function ApiKeys() {
  const { data, reload } = useLoad('/api/api-keys');
  const projects = useLoad('/api/key-projects');
  const [secret, setSecret] = useState('');
  const [fullSecrets, setFullSecrets] = useState<Record<string, string>>({});
  const [configKey, setConfigKey] = useState<any>(null);
  const [editingKey, setEditingKey] = useState<any>(null);
  const [detailKey, setDetailKey] = useState<any>(null);
  const [projectFilter, setProjectFilter] = useState('all');
  const [createOpen, setCreateOpen] = useState(false);
  const rows = (data ?? []).map((row: any) => ({ ...row, projectName: row.project?.name ?? row.projectName ?? '未分组' }));
  const filteredRows = projectFilter === 'all'
    ? rows
    : projectFilter === 'none'
      ? rows.filter((row: any) => !row.projectId)
      : rows.filter((row: any) => row.projectId === projectFilter);
  async function createKey() {
    setCreateOpen(true);
  }
  async function submitCreateKey(body: any) {
    const key = await api('/api/api-keys', { method: 'POST', body: JSON.stringify(body) });
    setSecret(key.secret);
    setFullSecrets((value) => ({ ...value, [key.id]: key.secret }));
    setConfigKey({ ...key, keyPreview: key.secret, hasFullSecret: true });
    setCreateOpen(false);
    showToast('API Key 已创建', 'success', '完整 Key 只会显示一次，请及时保存或导入客户端。');
    reload();
    projects.reload();
  }
  async function regenerate(id: string) {
    const key = await api(`/api/api-keys/${id}/regenerate`, { method: 'POST' });
    setSecret(key.secret);
    setFullSecrets((value) => ({ ...value, [key.id]: key.secret }));
    setConfigKey({ ...key, keyPreview: key.secret, hasFullSecret: true });
    showToast('API Key 已重新生成', 'success');
    reload();
  }
  async function importToCcs(row: any) {
    const config = await api(`/api/api-keys/${row.id}/config`);
    const credential = fullSecrets[row.id] ?? config?.secret;
    if (!credential) {
      showToast('完整 API Key 不可用', 'info', '为了安全，完整 API Key 只在创建或重新生成时显示一次。请先点击“重新生成”，生成后即可一键导入 CCS。');
      return;
    }
    const baseUrl = config?.baseUrl ?? 'http://127.0.0.1:4000/v1';
    const model = pickStableDefaultModel(config?.models);
    openCcSwitch(buildCcSwitchLink(baseUrl, credential, model, 'codex'));
  }
  async function toggleKey(row: any) {
    const nextStatus = row.status === 'ACTIVE' ? 'DISABLED' : 'ACTIVE';
    await api(`/api/api-keys/${row.id}`, { method: 'PATCH', body: JSON.stringify({ status: nextStatus }) });
    showToast(nextStatus === 'ACTIVE' ? 'API Key 已启用' : 'API Key 已禁用', 'success');
    reload();
  }
  async function editKey(row: any) {
    setEditingKey(row);
  }
  async function deleteKey(id: string) {
    const confirmed = await confirmAction({
      title: '删除 API Key？',
      description: '删除后该 API Key 会立即失效，客户端将无法继续使用。',
      confirmText: '删除',
      danger: true,
    });
    if (!confirmed) return;
    await api(`/api/api-keys/${id}`, { method: 'DELETE' });
    showToast('API Key 已删除', 'success');
    reload();
  }
  async function submitEditKey(name: string) {
    if (!editingKey || !name || name === editingKey.name) {
      setEditingKey(null);
      return;
    }
    await api(`/api/api-keys/${editingKey.id}`, { method: 'PATCH', body: JSON.stringify({ name }) });
    setEditingKey(null);
    showToast('密钥名称已更新', 'success');
    reload();
  }
  return (
    <View title="API 密钥" action={<button className="btn btn-primary" onClick={createKey}><Plus size={16} />创建 Key</button>}>
      {secret && <SecretBox secret={secret} />}
      <div className="panel mb-4 flex flex-wrap items-center gap-2 p-3">
        <span className="text-sm font-semibold">项目筛选</span>
        <button className={`btn ${projectFilter === 'all' ? 'btn-primary' : ''}`} onClick={() => setProjectFilter('all')}>全部 {rows.length}</button>
        <button className={`btn ${projectFilter === 'none' ? 'btn-primary' : ''}`} onClick={() => setProjectFilter('none')}>未分组 {rows.filter((row: any) => !row.projectId).length}</button>
        {(projects.data ?? []).map((project: any) => (
          <button key={project.id} className={`btn ${projectFilter === project.id ? 'btn-primary' : ''}`} onClick={() => setProjectFilter(project.id)}>
            {project.name} {rows.filter((row: any) => row.projectId === project.id).length}
          </button>
        ))}
      </div>
      <DataTable
        title="密钥列表"
        rows={filteredRows}
        columns={['name', 'projectName', 'keyPreview', 'quotaLimit', 'quotaUsed', 'dailyLimit', 'expiresAt', 'lastUsedAt', 'status', 'createdAt']}
        renderAction={(row: any) => (
          <div className="key-actions">
            <button className="key-action" onClick={() => setDetailKey(row)} title="详情">
              <BarChart3 size={15} />
              <span>详情</span>
            </button>
            <button className="key-action" onClick={() => setConfigKey({ ...row, keyPreview: fullSecrets[row.id] ?? row.keyPreview, hasFullSecret: Boolean(fullSecrets[row.id] || row.hasFullSecret) })} title="使用密钥">
              <Terminal size={15} />
              <span>使用密钥</span>
            </button>
            <button className="key-action" onClick={() => importToCcs(row)} title="导入到 CCS">
              <Upload size={15} />
              <span>导入到 CCS</span>
            </button>
            <button className="key-action" onClick={() => toggleKey(row)} title={row.status === 'ACTIVE' ? '禁用' : '启用'}>
              {row.status === 'ACTIVE' ? <Ban size={15} /> : <RefreshCw size={15} />}
              <span>{row.status === 'ACTIVE' ? '禁用' : '启用'}</span>
            </button>
            <button className="key-action" onClick={() => editKey(row)} title="编辑">
              <Pencil size={15} />
              <span>编辑</span>
            </button>
            <button className="key-action danger" onClick={() => deleteKey(row.id)} title="删除">
              <Trash2 size={15} />
              <span>删除</span>
            </button>
          </div>
        )}
      />
      {createOpen && <CreateApiKeyDialog projects={projects.data ?? []} onClose={() => setCreateOpen(false)} onCreate={submitCreateKey} />}
      {configKey && <KeyConfigDialog apiKey={configKey} onClose={() => setConfigKey(null)} />}
      {editingKey && <EditApiKeyDialog apiKey={editingKey} onClose={() => setEditingKey(null)} onSave={submitEditKey} />}
      {detailKey && <ApiKeyDetailDrawer apiKey={detailKey} onClose={() => setDetailKey(null)} />}
    </View>
  );
}

function CreateApiKeyDialog({ projects, onClose, onCreate }: { projects: any[]; onClose: () => void; onCreate: (body: any) => void }) {
  const [form, setForm] = useState({
    name: '我的 API 密钥',
    projectId: '',
    projectName: '',
    customKeyEnabled: false,
    ipRestrictionEnabled: false,
    ipAllowList: '',
    quotaEnabled: false,
    quotaLimit: '',
    rateLimitEnabled: false,
    rpmLimit: '',
    tpmLimit: '',
    expiresEnabled: false,
    expiresAt: '',
  });
  function setField(key: string, value: any) {
    setForm((current) => ({ ...current, [key]: value }));
  }
  function submit(event: FormEvent) {
    event.preventDefault();
    onCreate({
      name: form.name,
      projectId: form.projectId || undefined,
      projectName: form.projectId ? undefined : form.projectName || undefined,
      customKeyEnabled: form.customKeyEnabled,
      ipRestrictionEnabled: form.ipRestrictionEnabled,
      ipAllowList: form.ipRestrictionEnabled ? form.ipAllowList : [],
      quotaEnabled: form.quotaEnabled,
      quotaLimit: form.quotaEnabled ? form.quotaLimit : null,
      rateLimitEnabled: form.rateLimitEnabled,
      rpmLimit: form.rateLimitEnabled ? form.rpmLimit : null,
      tpmLimit: form.rateLimitEnabled ? form.tpmLimit : null,
      expiresAt: form.expiresEnabled && form.expiresAt ? form.expiresAt : null,
    });
  }
  return (
    <div className="dialog-backdrop fixed inset-0 z-50 grid place-items-center bg-black/45 p-4">
      <form className="dialog-panel w-full max-w-xl overflow-hidden rounded-lg bg-[var(--panel)] text-[var(--text)] shadow-[var(--shadow)]" onSubmit={submit}>
        <div className="flex items-center justify-between border-b border-[#e5e7eb] px-6 py-5">
          <h2 className="text-xl font-bold">创建密钥</h2>
          <button type="button" className="icon-close" onClick={onClose}><X size={18} /></button>
        </div>
        <div className="grid max-h-[72vh] gap-4 overflow-y-auto px-6 py-5">
          <label className="block text-sm">
            名称
            <input className="input mt-1 border-[#d1d5db] bg-white text-[#111827]" value={form.name} onChange={(event) => setField('name', event.target.value)} required />
          </label>
          <label className="block text-sm">
            项目 / 分组
            <select className="input mt-1 border-[#d1d5db] bg-white text-[#111827]" value={form.projectId} onChange={(event) => setField('projectId', event.target.value)}>
              <option value="">新建或不选择项目</option>
              {projects.map((project) => <option key={project.id} value={project.id}>{project.name}</option>)}
            </select>
          </label>
          {!form.projectId && (
            <input className="input border-[#d1d5db] bg-white text-[#111827]" placeholder="新项目名称，可空" value={form.projectName} onChange={(event) => setField('projectName', event.target.value)} />
          )}
          <ToggleRow label="自定义密钥" checked={form.customKeyEnabled} onChange={(checked) => setField('customKeyEnabled', checked)} disabled />
          <ToggleRow label="IP 限制" checked={form.ipRestrictionEnabled} onChange={(checked) => setField('ipRestrictionEnabled', checked)} />
          {form.ipRestrictionEnabled && <textarea className="input min-h-24 border-[#d1d5db] bg-white text-[#111827]" placeholder="每行一个 IP 或 CIDR，例如 127.0.0.1/32" value={form.ipAllowList} onChange={(event) => setField('ipAllowList', event.target.value)} />}
          <ToggleRow label="额度限制" checked={form.quotaEnabled} onChange={(checked) => setField('quotaEnabled', checked)} />
          {form.quotaEnabled && <input className="input border-[#d1d5db] bg-white text-[#111827]" inputMode="decimal" placeholder="$ 输入 USD 额度限制，0 表示无限制" value={form.quotaLimit} onChange={(event) => setField('quotaLimit', event.target.value)} />}
          <ToggleRow label="速率限制" checked={form.rateLimitEnabled} onChange={(checked) => setField('rateLimitEnabled', checked)} />
          {form.rateLimitEnabled && (
            <div className="grid grid-cols-2 gap-3">
              <input className="input border-[#d1d5db] bg-white text-[#111827]" inputMode="numeric" placeholder="RPM" value={form.rpmLimit} onChange={(event) => setField('rpmLimit', event.target.value)} />
              <input className="input border-[#d1d5db] bg-white text-[#111827]" inputMode="numeric" placeholder="TPM" value={form.tpmLimit} onChange={(event) => setField('tpmLimit', event.target.value)} />
            </div>
          )}
          <ToggleRow label="密钥有效期" checked={form.expiresEnabled} onChange={(checked) => setField('expiresEnabled', checked)} />
          {form.expiresEnabled && <input className="input border-[#d1d5db] bg-white text-[#111827]" type="datetime-local" value={form.expiresAt} onChange={(event) => setField('expiresAt', event.target.value)} />}
        </div>
        <div className="flex justify-end gap-3 border-t border-[#e5e7eb] px-6 py-4">
          <button className="btn" type="button" onClick={onClose}>取消</button>
          <button className="btn btn-primary" type="submit">创建</button>
        </div>
      </form>
    </div>
  );
}

function EditApiKeyDialog({ apiKey, onClose, onSave }: { apiKey: any; onClose: () => void; onSave: (name: string) => void }) {
  const [name, setName] = useState(apiKey.name ?? '');
  return (
    <div className="dialog-backdrop fixed inset-0 z-50 grid place-items-center bg-black/45 p-4">
      <form
        className="dialog-panel w-full max-w-md overflow-hidden rounded-lg bg-[var(--panel)] text-[var(--text)] shadow-[var(--shadow)]"
        onSubmit={(event) => {
          event.preventDefault();
          onSave(name.trim());
        }}
      >
        <div className="flex items-center justify-between border-b px-6 py-5" style={{ borderColor: 'var(--line)' }}>
          <h2 className="text-xl font-bold">编辑密钥</h2>
          <button type="button" className="icon-close" onClick={onClose}><X size={18} /></button>
        </div>
        <div className="px-6 py-5">
          <label className="block text-sm">
            名称
            <input className="input mt-2" value={name} onChange={(event) => setName(event.target.value)} autoFocus required />
          </label>
        </div>
        <div className="flex justify-end gap-3 border-t px-6 py-4" style={{ borderColor: 'var(--line)' }}>
          <button className="btn" type="button" onClick={onClose}>取消</button>
          <button className="btn btn-primary" type="submit">保存</button>
        </div>
      </form>
    </div>
  );
}

function ApiKeyDetailDrawer({ apiKey, onClose }: { apiKey: any; onClose: () => void }) {
  const [from, setFrom] = useState(defaultDateInput(-7));
  const [to, setTo] = useState(defaultDateInput(1));
  const path = `/api/usage-logs?take=500&apiKeyId=${encodeURIComponent(apiKey.id)}${from ? `&from=${encodeURIComponent(from)}` : ''}${to ? `&to=${encodeURIComponent(to)}` : ''}`;
  const usage = useLoad(path);
  const rows = usage.data ?? [];
  const totalTokens = rows.reduce((sum: number, row: any) => sum + Number(row.totalTokens ?? 0), 0);
  const totalAmount = rows.reduce((sum: number, row: any) => sum + Number(row.amount ?? 0), 0);
  const failed = rows.filter((row: any) => row.status !== 'SUCCESS').length;
  return (
    <div className="dialog-backdrop fixed inset-0 z-50 bg-black/40">
      <div className="dialog-panel ml-auto h-full w-full max-w-6xl overflow-y-auto bg-[var(--bg)] p-5 shadow-[var(--shadow)]">
        <div className="mb-4 flex items-center justify-between">
          <div>
            <div className="flex items-center gap-2 text-lg font-bold">
              {apiKey.name}
              <GroupBadge label={apiKey.projectName || '未分组'} />
            </div>
            <div className="mt-1 text-sm muted">{apiKey.keyPreview} / {apiKey.status}</div>
          </div>
          <button className="btn" onClick={onClose}>关闭</button>
        </div>
        <div className="grid grid-cols-4 gap-3">
          <Metric label="请求数" value={rows.length} />
          <Metric label="Token" value={totalTokens} />
          <Metric label="消费" value={money(totalAmount)} />
          <Metric label="异常请求" value={failed} />
        </div>
        <div className="panel mt-4 grid gap-3 p-3 md:grid-cols-[1fr_1fr_auto]">
          <label className="text-sm">
            <CalendarDays className="mr-2 inline" size={15} />开始时间
            <input className="input mt-1" type="datetime-local" value={from} onChange={(event) => setFrom(event.target.value)} />
          </label>
          <label className="text-sm">
            <CalendarDays className="mr-2 inline" size={15} />结束时间
            <input className="input mt-1" type="datetime-local" value={to} onChange={(event) => setTo(event.target.value)} />
          </label>
          <button className="btn self-end" onClick={usage.reload}>刷新</button>
        </div>
        <UsageTrend rows={rows} />
        <DataTable title="该 Key 使用明细" rows={rows} columns={['modelName', 'inputTokens', 'outputTokens', 'totalTokens', 'amount', 'status', 'createdAt']} />
      </div>
    </div>
  );
}

function ToggleRow({ label, checked, onChange, disabled }: { label: string; checked: boolean; onChange: (checked: boolean) => void; disabled?: boolean }) {
  return (
    <label className={`flex items-center justify-between text-sm ${disabled ? 'opacity-50' : ''}`}>
      <span>{label}</span>
      <input type="checkbox" checked={checked} disabled={disabled} onChange={(event) => onChange(event.target.checked)} />
    </label>
  );
}

function KeyConfigDialog({ apiKey, onClose }: { apiKey: any; onClose: () => void }) {
  const config = useLoad(`/api/api-keys/${apiKey.id}/config`);
  const [tool, setTool] = useState('codex');
  const [os, setOs] = useState('unix');
  const [ccsInput, setCcsInput] = useState('{\n  "providers": {\n    "loucer-api": {}\n  }\n}');
  const [ccsResult, setCcsResult] = useState('');
  const baseUrl = config.data?.baseUrl ?? 'http://127.0.0.1:4000/v1';
  const models = config.data?.models ?? [];
  const model = pickStableDefaultModel(models);
  const fallbackSecret = apiKey.hasFullSecret && !isMaskedSecret(apiKey.keyPreview) ? apiKey.keyPreview : '';
  const credential = config.data?.secret ?? fallbackSecret;
  const displayCredential = credential || apiKey.keyPreview;
  const hasUsableSecret = Boolean(credential);
  const rootUrl = baseUrl.replace(/\/v1\/?$/, '');
  const snippets = buildKeySnippets(tool, os, rootUrl, baseUrl, displayCredential, model);

  async function convert() {
    if (!hasUsableSecret) {
      showToast('完整 API Key 不可用', 'info', '请重新生成后立即导入 CCS。');
      return;
    }
    try {
      const result = await api(`/api/api-keys/${apiKey.id}/ccswitch/convert`, {
        method: 'POST',
        body: JSON.stringify({ config: ccsInput }),
      });
      setCcsResult(JSON.stringify(result.config, null, 2));
    } catch (error: any) {
      showToast('CCS 配置转换失败', 'error', error?.message ?? '请重新生成 API Key 后再试。');
    }
  }

  function openCcs() {
    if (!hasUsableSecret) {
      showToast('完整 API Key 不可用', 'info', '请重新生成后立即导入 CCS。');
      return;
    }
    openCcSwitch(buildCcSwitchLink(baseUrl, credential, model, 'codex'));
  }

  return (
    <div className="dialog-backdrop fixed inset-0 z-50 grid place-items-center bg-black/50 p-4 backdrop-blur-sm">
      <div className="dialog-panel max-h-[92vh] w-full max-w-5xl overflow-hidden rounded-lg bg-[var(--panel)] text-[var(--text)] shadow-[var(--shadow)]">
        <div className="flex items-center justify-between border-b border-[#e5e7eb] px-6 py-5">
          <div>
            <h2 className="text-xl font-bold">使用 API 密钥</h2>
            <p className="mt-2 text-sm text-[#6b7280]">将以下配置添加到对应工具的配置目录中。</p>
          </div>
          <button className="icon-close" onClick={onClose}><X size={18} /></button>
        </div>
        <div className="max-h-[calc(92vh-86px)] overflow-y-auto px-6 py-4">
          <div className="mb-4 flex flex-wrap items-center gap-3">
            <button className="btn btn-primary" onClick={openCcs} disabled={!hasUsableSecret}>导入到 CCS</button>
            {!hasUsableSecret && <span className="text-sm text-[var(--warning)]">历史 Key 只显示脱敏值；如需一键导入完整 Key，请重新生成后立即导入。</span>}
          </div>

          <div className="mb-5 grid gap-4 md:grid-cols-2">
            <ClientConfigCard
              title="Codex CLI 客户端配置"
              text={`Base URL: ${baseUrl}
API Key: ${displayCredential}
Model: ${model}
Compatible APIs: /v1/responses, /v1/chat/completions`}
            />
            <ClientConfigCard
              title="IDE 内 Codex 插件配置"
              text={`API Base / Base URL: ${baseUrl}
API Key / Token: ${displayCredential}
Model: ${model}
Chat Endpoint: /v1/chat/completions
Responses Endpoint: /v1/responses`}
            />
          </div>

          <div className="border-b border-[#e5e7eb]">
            {[
              ['codex', 'Codex CLI'],
              ['codex-ws', 'Codex CLI (WebSocket)'],
              ['opencode', 'OpenCode'],
            ].map(([id, label]) => (
              <button key={id} className={`mr-4 border-b-2 px-1 py-3 text-sm ${tool === id ? 'border-[var(--brand)] text-[var(--brand-text)]' : 'border-transparent text-[#667085]'}`} onClick={() => setTool(id)}>
                {label}
              </button>
            ))}
          </div>

          <div className="border-b border-[#e5e7eb]">
            {[
              ['unix', 'macOS / Linux'],
              ['windows', 'Windows'],
            ].map(([id, label]) => (
              <button key={id} className={`mr-6 border-b-2 px-1 py-4 text-sm ${os === id ? 'border-[var(--brand)] text-[var(--brand-text)]' : 'border-transparent text-[#667085]'}`} onClick={() => setOs(id)}>
                {label}
              </button>
            ))}
          </div>

          <div className="mt-4 text-sm text-[var(--warning)]">请确保以下内容位于对应配置文件的正确位置。</div>
          <div className="mt-3 grid gap-4">
            {snippets.map((snippet) => <CodeBlock key={snippet.path} path={snippet.path} text={snippet.text} />)}
          </div>

          <div className="mt-5 rounded-lg border border-[#e5e7eb] p-4">
            <div className="mb-2 font-bold">CCSwitch 配置转换</div>
            <p className="mb-3 text-sm text-[#667085]">可粘贴 CC Switch / CCS 现有 provider 配置，系统会替换 Base URL 和 Key 字段。</p>
            <textarea className="input min-h-32 border-[#d1d5db] bg-white font-mono text-xs text-[#111827]" value={ccsInput} onChange={(event) => setCcsInput(event.target.value)} />
            <button className="btn mt-2" onClick={convert} disabled={!hasUsableSecret}>转换</button>
            {ccsResult && <textarea className="input mt-2 min-h-32 border-[#d1d5db] bg-white font-mono text-xs text-[#111827]" readOnly value={ccsResult} />}
          </div>
        </div>
        <div className="flex justify-end border-t border-[#e5e7eb] px-6 py-4">
          <button className="btn" onClick={onClose}>关闭</button>
        </div>
      </div>
    </div>
  );
}

function isMaskedSecret(value: string) {
  return value.includes('****');
}

function ClientConfigCard({ title, text }: { title: string; text: string }) {
  return (
    <div className="rounded-lg border border-[#d1d5db] bg-[#f8fafc] p-4">
      <div className="mb-2 flex items-center justify-between gap-3">
        <div className="font-bold">{title}</div>
        <button className="btn min-h-8 px-3 text-xs" onClick={() => navigator.clipboard.writeText(text).then(() => showToast('配置已复制', 'success'))}>复制</button>
      </div>
      <pre className="whitespace-pre-wrap rounded-md bg-white p-3 text-xs leading-5 text-[#111827]">{text}</pre>
    </div>
  );
}

function CodeBlock({ path, text }: { path: string; text: string }) {
  return (
    <div className="overflow-hidden rounded-lg bg-[#111827] text-white">
      <div className="flex items-center justify-between bg-[#1f2937] px-4 py-2 text-xs text-[#cbd5e1]">
        <span>{path}</span>
        <button className="rounded-md bg-[#374151] px-3 py-1 text-xs text-white" onClick={() => navigator.clipboard.writeText(text).then(() => showToast('配置片段已复制', 'success'))}>
          复制
        </button>
      </div>
      <pre className="max-h-96 overflow-auto whitespace-pre-wrap p-4 text-sm leading-6">{text}</pre>
    </div>
  );
}

function Models() {
  const { data, reload } = useLoad('/api/models');
  return (
    <View title="模型列表" onReload={reload}>
      <DataTable title="可用模型" rows={data ?? []} columns={['name', 'displayName', 'vendor', 'contextLength', 'supportsStream']} />
    </View>
  );
}

function Usage() {
  const [model, setModel] = useState('');
  const [status, setStatus] = useState('');
  const path = `/api/usage-logs?take=200${model ? `&model=${encodeURIComponent(model)}` : ''}${status ? `&status=${encodeURIComponent(status)}` : ''}`;
  const { data, reload } = useLoad(path);
  return (
    <View title="使用记录" onReload={reload}>
      <div className="panel mb-4 grid grid-cols-[1fr_180px_auto] gap-3 p-3">
        <input className="input" placeholder="按模型筛选" value={model} onChange={(event) => setModel(event.target.value)} />
        <select className="input" value={status} onChange={(event) => setStatus(event.target.value)}>
          <option value="">全部状态</option>
          <option value="SUCCESS">成功</option>
          <option value="FAILED">失败</option>
          <option value="PARTIAL">部分</option>
        </select>
        <button className="btn" onClick={() => downloadJson(data ?? [], 'usage-logs.json')}>
          导出 JSON
        </button>
      </div>
      <DataTable title="请求明细" rows={data ?? []} columns={['modelName', 'inputTokens', 'outputTokens', 'amount', 'status', 'createdAt']} />
    </View>
  );
}

function WalletView() {
  const wallet = useLoad('/api/wallet');
  const tx = useLoad('/api/wallet/transactions');
  const records = useLoad('/api/redeem/records');
  const [code, setCode] = useState('');
  const [amount, setAmount] = useState('');
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');
  async function redeem() {
    setNotice('');
    setError('');
    await api('/api/redeem', { method: 'POST', body: JSON.stringify({ code }) });
    setCode('');
    wallet.reload();
    tx.reload();
    records.reload();
  }
  async function testRecharge() {
    setNotice('');
    setError('');
    try {
      const result = await api('/api/wallet/test-recharge', { method: 'POST', body: JSON.stringify({ amount }) });
      if (!result.ok) {
        setError(result.message ?? '充值失败');
        return;
      }
      setAmount('');
      setNotice(`已充值 ${money(result.amount)}，当前余额 ${money(result.balance)}`);
      wallet.reload();
      tx.reload();
    } catch (err: any) {
      setError(err.message ?? '充值失败');
    }
  }
  return (
    <View title="充值 / 兑换">
      {(notice || error) && <div className={`mb-3 text-sm ${error ? 'text-[var(--danger)]' : 'text-[var(--success)]'}`}>{error || notice}</div>}
      <div className="grid gap-4 lg:grid-cols-[1fr_340px]">
      <div className="panel mb-4 flex items-center justify-between p-4">
        <div>
          <div className="text-sm muted">当前余额</div>
          <div className="text-3xl font-bold">{money(wallet.data?.balance)}</div>
        </div>
        <div className="grid gap-2">
          <div className="flex gap-2">
            <input className="input w-72" inputMode="decimal" placeholder="测试充值金额" value={amount} onChange={(event) => setAmount(event.target.value)} />
            <button className="btn btn-primary" onClick={testRecharge}>
              <BadgeDollarSign size={16} />充值
            </button>
          </div>
          <div className="flex gap-2">
            <input className="input w-72" placeholder="兑换码" value={code} onChange={(event) => setCode(event.target.value)} />
            <button className="btn" onClick={redeem}>
              <BadgeDollarSign size={16} />兑换
            </button>
          </div>
        </div>
      </div>
      <div className="panel p-4">
        <div className="font-bold">测试期充值</div>
        <p className="mt-2 text-sm muted">当前可直接输入金额增加账户余额。余额不会按月清零，API 调用按 OpenAI GPT 文本 Token 标准价扣费。</p>
      </div>
      </div>
      <DataTable title="最近兑换" rows={records.data ?? []} columns={['amount', 'balanceAfter', 'remark', 'createdAt']} />
      <DataTable title="余额流水" rows={tx.data ?? []} columns={['type', 'amount', 'balanceAfter', 'remark', 'createdAt']} />
    </View>
  );
}

function ChannelStatus() {
  const { data, reload } = useLoad('/api/channel-status');
  const [q, setQ] = useState('');
  const rows = (data ?? []).filter((row: any) => `${row.name} ${row.type} ${(row.models ?? []).join(' ')}`.toLowerCase().includes(q.toLowerCase()));
  return (
    <View title="渠道状态" onReload={reload}>
      <div className="panel mb-4 grid grid-cols-[1fr_auto_auto_auto] gap-3 p-3">
        <input className="input" placeholder="搜索渠道或模型..." value={q} onChange={(event) => setQ(event.target.value)} />
        <button className="btn">7 天</button>
        <button className="btn">15 天</button>
        <button className="btn">30 天</button>
      </div>
      <DataTable title="可用渠道" rows={rows} columns={['name', 'type', 'status', 'priority', 'models', 'updatedAt']} />
    </View>
  );
}

function Subscriptions() {
  const { data, reload } = useLoad('/api/subscriptions');
  return (
    <View title="我的订阅" onReload={reload}>
      <div className="grid gap-4 md:grid-cols-3">
        <Metric label="当前权益" value={data?.planName ?? '余额计费'} />
        <Metric label="余额" value={money(data?.balance)} />
        <Metric label="可用模型" value={data?.enabledModels ?? 0} />
      </div>
      <div className="panel mt-4 p-4">
        <div className="mb-2 text-lg font-bold">账户权益</div>
        <div className="grid gap-3 md:grid-cols-4">
          <Metric label="启用 Key" value={data?.apiKeyCount ?? 0} />
          <Metric label="今日请求" value={data?.todayRequests ?? 0} />
          <Metric label="今日 Token" value={data?.todayTokens ?? 0} />
          <Metric label="今日消费" value={money(data?.todaySpend)} />
        </div>
        <p className="mt-4 text-sm muted">{data?.renewText}</p>
      </div>
    </View>
  );
}

function Profile({ session, setSession }: { session: any; setSession: (value: any) => void }) {
  const [name, setName] = useState(session.user?.name ?? '');
  const [password, setPassword] = useState('');
  const [notice, setNotice] = useState('');
  async function saveName() {
    const user = await api('/api/profile', { method: 'PATCH', body: JSON.stringify({ name }) });
    setSession({ user });
    setNotice('资料已更新');
  }
  async function updatePassword() {
    await api('/api/profile/password', { method: 'PATCH', body: JSON.stringify({ password }) });
    setPassword('');
    setNotice('密码已更新');
  }
  return (
    <View title="个人资料">
      <div className="grid gap-4 lg:grid-cols-[320px_1fr]">
        <div className="panel p-4">
          <div className="grid h-20 w-20 place-items-center rounded-full bg-[var(--brand)] text-2xl font-bold text-white">
            {(session.user?.name ?? session.user?.email ?? 'U').slice(0, 1).toUpperCase()}
          </div>
          <div className="mt-4 font-bold">{session.user?.email}</div>
          <div className="text-sm muted">{session.user?.role}</div>
        </div>
        <div className="panel p-4">
          <div className="mb-4 text-lg font-bold">资料与安全</div>
          {notice && <div className="mb-3 text-sm text-[var(--success)]">{notice}</div>}
          <label className="mb-3 block text-sm">
            用户名
            <input className="input mt-1" value={name} onChange={(event) => setName(event.target.value)} />
          </label>
          <button className="btn btn-primary mb-6" onClick={saveName}>更新资料</button>
          <label className="mb-3 block text-sm">
            新密码
            <input className="input mt-1" type="password" value={password} onChange={(event) => setPassword(event.target.value)} />
          </label>
          <button className="btn" onClick={updatePassword} disabled={!password}>修改密码</button>
          <div className="mt-6 grid gap-3 md:grid-cols-3">
            <InfoTile title="邮箱" value={session.user?.email} />
            <InfoTile title="LinuxDo" value="未绑定" />
            <InfoTile title="微信" value="未绑定" />
          </div>
        </div>
      </div>
    </View>
  );
}

function ImageStudio() {
  const models = useLoad('/api/models');
  const [mode, setMode] = useState('text');
  const [prompt, setPrompt] = useState('');
  const [model, setModel] = useState('');
  const [ratio, setRatio] = useState('1:1');
  const [count, setCount] = useState(1);
  return (
    <View title="图像工作室">
      <div className="grid gap-4 lg:grid-cols-[1fr_360px]">
        <div className="panel p-4">
          <div className="mb-3 flex gap-2">
            <button className={`btn ${mode === 'text' ? 'btn-primary' : ''}`} onClick={() => setMode('text')}>文本生图</button>
            <button className={`btn ${mode === 'image' ? 'btn-primary' : ''}`} onClick={() => setMode('image')}>图生图</button>
          </div>
          <textarea className="input min-h-48" placeholder="输入图片提示词..." value={prompt} onChange={(event) => setPrompt(event.target.value)} />
          <div className="mt-3 grid gap-3 md:grid-cols-3">
            <select className="input" value={model} onChange={(event) => setModel(event.target.value)}>
              <option value="">选择模型</option>
              {(models.data ?? []).map((item: any) => <option key={item.name} value={item.name}>{item.name}</option>)}
            </select>
            <select className="input" value={ratio} onChange={(event) => setRatio(event.target.value)}>
              <option>1:1</option>
              <option>5:4</option>
              <option>9:16</option>
              <option>21:9</option>
            </select>
            <input className="input" type="number" min={1} max={4} value={count} onChange={(event) => setCount(Number(event.target.value))} />
          </div>
          <button className="btn btn-primary mt-3" disabled>生成图片</button>
        </div>
        <div className="panel p-4">
          <div className="font-bold">生成结果</div>
          <div className="mt-4 grid aspect-square place-items-center rounded border border-dashed" style={{ borderColor: 'var(--line)' }}>
            <span className="muted">第一版先预留界面，图片生成接口后续接入</span>
          </div>
          <div className="mt-4 font-bold">历史记录</div>
          <p className="text-sm muted">暂无生成历史</p>
        </div>
      </div>
    </View>
  );
}

function InfoTile({ title, value }: { title: string; value: any }) {
  return (
    <div className="rounded border p-3" style={{ borderColor: 'var(--line)' }}>
      <div className="text-xs muted">{title}</div>
      <div className="mt-1 text-sm">{value}</div>
    </div>
  );
}

function GroupBadge({ label }: { label: string }) {
  return (
    <span className="group-badge">
      {label}
    </span>
  );
}

function UsageTrend({ rows, title = 'Token 使用趋势' }: { rows: any[]; title?: string }) {
  const buckets = useMemo(() => {
    const map = new Map<string, { label: string; tokens: number; requests: number; amount: number }>();
    for (let index = 6; index >= 0; index -= 1) {
      const date = new Date();
      date.setDate(date.getDate() - index);
      const key = date.toISOString().slice(0, 10);
      map.set(key, { label: key.slice(5), tokens: 0, requests: 0, amount: 0 });
    }
    for (const row of rows ?? []) {
      const key = String(row.createdAt ?? '').slice(0, 10);
      if (!map.has(key)) continue;
      const bucket = map.get(key)!;
      bucket.tokens += Number(row.totalTokens ?? 0);
      bucket.requests += 1;
      bucket.amount += Number(row.amount ?? 0);
    }
    return Array.from(map.values());
  }, [rows]);
  const maxTokens = Math.max(1, ...buckets.map((item) => item.tokens));
  return (
    <div className="panel mt-4 p-4">
      <div className="mb-3 flex items-center justify-between">
        <div className="font-bold">{title}</div>
        <div className="text-xs muted">近 7 天</div>
      </div>
      <div className="trend-grid">
        {buckets.map((bucket) => (
          <div className="trend-column" key={bucket.label}>
            <div className="trend-bar-wrap">
              <div className="trend-bar" style={{ height: `${Math.max(6, (bucket.tokens / maxTokens) * 100)}%` }} />
            </div>
            <div className="mt-2 text-xs muted">{bucket.label}</div>
            <div className="text-xs">{bucket.tokens}</div>
          </div>
        ))}
      </div>
    </div>
  );
}

function Admin({ section }: { section: string }) {
  const dashboard = useLoad('/api/admin/dashboard');
  const models = useLoad('/api/admin/models');
  const channels = useLoad('/api/admin/channels');
  const upstreamKeys = useLoad('/api/admin/upstream-keys');
  const upstreamHealth = useLoad('/api/admin/upstream-keys/health');
  const [upstreamFilter, setUpstreamFilter] = useState('all');
  const [selectedUpstreamIds, setSelectedUpstreamIds] = useState<string[]>([]);
  const [userSearch, setUserSearch] = useState('');
  const users = useLoad(`/api/admin/users${userSearch.trim() ? `?q=${encodeURIComponent(userSearch.trim())}` : ''}`);
  const apiKeys = useLoad('/api/admin/api-keys');
  const adminUsage = useLoad('/api/admin/usage-logs?take=300');
  const [auditAction, setAuditAction] = useState('');
  const [auditTarget, setAuditTarget] = useState('');
  const auditPath = `/api/admin/audit-logs?take=300${auditAction ? `&action=${encodeURIComponent(auditAction)}` : ''}${auditTarget ? `&target=${encodeURIComponent(auditTarget)}` : ''}`;
  const auditLogs = useLoad(auditPath);
  const runtimeConfig = useLoad('/api/admin/runtime-config');
  const [selectedUserId, setSelectedUserId] = useState('');
  const [editingUpstreamKey, setEditingUpstreamKey] = useState<any>(null);
  const userDetail = useLoad(selectedUserId ? `/api/admin/users/${selectedUserId}` : '');
  const upstreamCounts = Object.fromEntries((dashboard.data?.upstreamKeyStats ?? []).map((item: any) => [item.status, item._count]));
  async function disableModel(id: string) {
    const confirmed = await confirmAction({ title: '下线模型？', description: '下线后用户将不能再选择该模型。', confirmText: '下线', danger: true });
    if (!confirmed) return;
    await api(`/api/admin/models/${id}`, { method: 'DELETE' });
    showToast('模型已下线', 'success');
    models.reload();
    dashboard.reload();
  }
  async function disableChannel(id: string) {
    const confirmed = await confirmAction({ title: '禁用渠道？', description: '禁用后绑定该渠道的模型请求可能不可用。', confirmText: '禁用', danger: true });
    if (!confirmed) return;
    await api(`/api/admin/channels/${id}`, { method: 'DELETE' });
    showToast('渠道已禁用', 'success');
    channels.reload();
    dashboard.reload();
  }
  async function testChannel(id: string) {
    const result = await api(`/api/admin/channels/${id}/test`, { method: 'POST' });
    showToast(result.ok ? '渠道可用' : '渠道测试失败', result.ok ? 'success' : 'error', `HTTP ${result.status}，耗时 ${result.latencyMs}ms。${result.statusText ?? ''}`);
  }
  async function testUpstreamKey(id: string) {
    const result = await api(`/api/admin/upstream-keys/${id}/test`, { method: 'POST' });
    showToast(result.ok ? '上游 Key 可用' : '上游 Key 测试失败', result.ok ? 'success' : 'error', `HTTP ${result.status}，耗时 ${result.latencyMs}ms。${result.statusText ?? ''}`);
    upstreamKeys.reload();
  }
  async function disableUpstreamKey(id: string) {
    const confirmed = await confirmAction({ title: '禁用上游 Key？', description: '禁用后调度器不会再选择这个上游 Key。', confirmText: '禁用', danger: true });
    if (!confirmed) return;
    await api(`/api/admin/upstream-keys/${id}/disable`, { method: 'POST' });
    showToast('上游 Key 已禁用', 'success');
    upstreamKeys.reload();
    dashboard.reload();
  }
  async function enableUpstreamKey(id: string) {
    await api(`/api/admin/upstream-keys/${id}/enable`, { method: 'POST' });
    showToast('上游 Key 已启用', 'success');
    upstreamKeys.reload();
    dashboard.reload();
  }
  async function deleteUpstreamKey(id: string) {
    const confirmed = await confirmAction({ title: '删除上游 Key？', description: '这里是软删除，不会在前端显示完整 Key。', confirmText: '删除', danger: true });
    if (!confirmed) return;
    await api(`/api/admin/upstream-keys/${id}`, { method: 'DELETE' });
    showToast('上游 Key 已删除', 'success');
    upstreamKeys.reload();
    dashboard.reload();
  }
  async function editUpstreamKey(row: any) {
    setEditingUpstreamKey(row);
  }
  async function submitEditUpstreamKey(values: { name: string; dailyTokenLimit: string }) {
    if (!editingUpstreamKey) return;
    await api(`/api/admin/upstream-keys/${editingUpstreamKey.id}`, { method: 'PATCH', body: JSON.stringify(values) });
    setEditingUpstreamKey(null);
    showToast('上游 Key 已更新', 'success');
    upstreamKeys.reload();
  }
  async function toggleUser(row: any) {
    const status = row.status === 'ACTIVE' ? 'DISABLED' : 'ACTIVE';
    await api(`/api/admin/users/${row.id}/status`, { method: 'PATCH', body: JSON.stringify({ status }) });
    showToast(status === 'ACTIVE' ? '用户已启用' : '用户已禁用', 'success');
    users.reload();
    if (selectedUserId === row.id) userDetail.reload();
  }
  async function toggleAdminApiKey(row: any) {
    const status = row.status === 'ACTIVE' ? 'DISABLED' : 'ACTIVE';
    await api(`/api/admin/api-keys/${row.id}/status`, { method: 'PATCH', body: JSON.stringify({ status }) });
    showToast(status === 'ACTIVE' ? '用户 API Key 已启用' : '用户 API Key 已禁用', 'success');
    apiKeys.reload();
    userDetail.reload();
  }
  async function bulkUpstream(action: string) {
    const actionLabels: Record<string, string> = {
      test: '批量测试',
      enable: '批量启用',
      disable: '批量禁用',
      reset: '批量重置失效状态',
      clearError: '批量清除错误',
      delete: '批量删除',
    };
    const confirmed = await confirmAction({
      title: `${actionLabels[action]}？`,
      description: `将对 ${selectedUpstreamIds.length} 个上游 Key 执行操作。`,
      confirmText: '执行',
      danger: ['disable', 'delete'].includes(action),
    });
    if (!confirmed) return;
    const result = await api('/api/admin/upstream-keys/bulk', {
      method: 'POST',
      body: JSON.stringify({ action, ids: selectedUpstreamIds }),
    });
    showToast(actionLabels[action] ?? '批量操作完成', 'success', `已处理 ${result.count ?? selectedUpstreamIds.length} 个 Key。`);
    setSelectedUpstreamIds([]);
    upstreamKeys.reload();
    upstreamHealth.reload();
    dashboard.reload();
  }
  function toggleUpstreamSelection(id: string) {
    setSelectedUpstreamIds((ids) => ids.includes(id) ? ids.filter((item) => item !== id) : [...ids, id]);
  }
  function setFilteredUpstreamSelection() {
    const ids = filteredUpstreamRows.map((row: any) => row.id);
    const allSelected = ids.every((id: string) => selectedUpstreamIds.includes(id));
    setSelectedUpstreamIds(allSelected ? selectedUpstreamIds.filter((id) => !ids.includes(id)) : Array.from(new Set([...selectedUpstreamIds, ...ids])));
  }
  const reloadAll = () => [dashboard.reload(), models.reload(), channels.reload(), upstreamKeys.reload(), upstreamHealth.reload(), users.reload(), apiKeys.reload(), adminUsage.reload(), auditLogs.reload(), runtimeConfig.reload()];
  const titles: Record<string, string> = {
    overview: '系统总览',
    users: '用户管理',
    upstream: '上游 Key 池',
    models: '渠道与模型',
    usage: '使用日志',
    audit: '审计日志',
    settings: '系统设置',
  };
  const upstreamRows = (upstreamKeys.data ?? []).map((row: any) => {
    const poolStatus = upstreamKeyPoolStatus(row);
    return { ...row, poolStatus: poolStatus.label, poolStatusKey: poolStatus.key };
  });
  const filteredUpstreamRows = upstreamFilter === 'all' ? upstreamRows : upstreamRows.filter((row: any) => row.poolStatusKey === upstreamFilter);
  const upstreamPoolCounts = {
    all: upstreamRows.length,
    disabled: upstreamRows.filter((row: any) => row.poolStatusKey === 'disabled').length,
    standby: upstreamRows.filter((row: any) => row.poolStatusKey === 'standby').length,
    used: upstreamRows.filter((row: any) => row.poolStatusKey === 'used').length,
    invalid: upstreamRows.filter((row: any) => row.poolStatusKey === 'invalid').length,
  };
  const todayTotal = Number(dashboard.data?.todayUsage?._count ?? 0);
  const todayFailed = Number(dashboard.data?.todayFailed ?? 0);
  const failureRate = todayTotal ? `${((todayFailed / todayTotal) * 100).toFixed(1)}%` : '0.0%';
  const cooldownCount = upstreamRows.filter((row: any) => row.status === 'COOLDOWN').length;
  return (
    <View title={titles[section] ?? '管理后台'} onReload={reloadAll}>
      {section === 'overview' && (
        <>
          <div className="grid grid-cols-4 gap-3">
            <Metric label="用户数" value={dashboard.data?.users ?? 0} />
            <Metric label="API Key" value={dashboard.data?.apiKeys ?? 0} />
            <Metric label="今日请求" value={todayTotal} />
            <Metric label="今日失败率" value={failureRate} />
            <Metric label="上游可用 Key" value={upstreamCounts.ACTIVE ?? 0} />
            <Metric label="冷却 Key" value={cooldownCount} />
            <Metric label="今日消耗" value={money(dashboard.data?.todayUsage?._sum?.amount)} />
            <Metric label="今日充值" value={money(dashboard.data?.todayRecharge?._sum?.amount)} />
          </div>
          <div className="mt-4 grid gap-4 lg:grid-cols-2">
            <UsageTrend rows={adminUsage.data ?? []} title="近期请求趋势" />
            <div className="panel p-4">
              <div className="mb-3 font-bold">运营状态</div>
              <div className="grid gap-2 text-sm">
                <InfoTile title="总收入" value={money(dashboard.data?.usage?._sum?.amount)} />
                <InfoTile title="总成本" value={money(dashboard.data?.usage?._sum?.cost)} />
                <InfoTile title="异常上游 Key" value={(upstreamCounts.ERROR ?? 0) + (upstreamCounts.EXHAUSTED ?? 0)} />
              </div>
            </div>
          </div>
          <DataTable title="最近错误请求" rows={dashboard.data?.recentErrors ?? []} columns={['requestType', 'modelName', 'status', 'statusCode', 'errorMessage', 'createdAt']} />
        </>
      )}

      {section === 'users' && (
        <>
          <div className="panel mb-4 grid grid-cols-[1fr_auto] gap-3 p-3">
            <input
              className="input"
              placeholder="搜索用户名称或邮箱"
              value={userSearch}
              onChange={(event) => setUserSearch(event.target.value)}
            />
            <button className="btn" onClick={() => users.reload()}>搜索</button>
          </div>
          <AdminForms mode="wallet" refresh={() => [users.reload(), dashboard.reload()]} users={users.data ?? []} models={models.data ?? []} channels={channels.data ?? []} />
          <DataTable
            title="用户"
            rows={users.data ?? []}
            columns={['email', 'name', 'role', 'status', 'balance', 'apiKeyCount', 'todayRequests', 'todaySpend', 'totalSpend', 'lastRequestAt', 'createdAt']}
            renderAction={(row: any) => (
              <div className="flex gap-2">
                <button className="btn" onClick={() => setSelectedUserId(row.id)}>详情</button>
                <button className="btn" onClick={() => toggleUser(row)}>{row.status === 'ACTIVE' ? '禁用' : '启用'}</button>
              </div>
            )}
          />
          {selectedUserId && (
            <AdminUserDetail
              userId={selectedUserId}
              detail={userDetail.data}
              onClose={() => setSelectedUserId('')}
              onToggleKey={toggleAdminApiKey}
            />
          )}
          <DataTable
            title="用户 API Key"
            rows={(apiKeys.data ?? []).map((row: any) => ({ ...row, projectName: row.project?.name ?? '' }))}
            columns={['userId', 'name', 'projectName', 'keyPreview', 'status', 'quotaLimit', 'quotaUsed', 'ipRestrictionEnabled', 'rpmLimit', 'expiresAt', 'lastUsedAt', 'createdAt']}
            renderAction={(row: any) => <button className="btn" onClick={() => toggleAdminApiKey(row)}>{row.status === 'ACTIVE' ? '禁用' : '启用'}</button>}
          />
        </>
      )}

      {section === 'upstream' && (
        <>
          <div className="grid grid-cols-4 gap-3">
            <Metric label="待用 Key" value={upstreamPoolCounts.standby} />
            <Metric label="已用 Key" value={upstreamPoolCounts.used} />
            <Metric label="已失效 Key" value={upstreamPoolCounts.invalid} />
            <Metric label="禁用 Key" value={upstreamPoolCounts.disabled} />
          </div>
          <AdminForms mode="upstream" refresh={() => [upstreamKeys.reload(), dashboard.reload()]} users={users.data ?? []} models={models.data ?? []} channels={channels.data ?? []} />
          <div className="panel mt-4 flex flex-wrap items-center gap-2 p-3">
            {[
              ['all', `全部 ${upstreamPoolCounts.all}`],
              ['standby', `待用 ${upstreamPoolCounts.standby}`],
              ['used', `已用 ${upstreamPoolCounts.used}`],
              ['invalid', `已失效 ${upstreamPoolCounts.invalid}`],
              ['disabled', `禁用 ${upstreamPoolCounts.disabled}`],
            ].map(([id, label]) => (
              <button key={id} className={`btn ${upstreamFilter === id ? 'btn-primary' : ''}`} onClick={() => setUpstreamFilter(id)}>
                {label}
              </button>
            ))}
            <span className="ml-auto text-sm muted">当前筛选结果：{filteredUpstreamRows.length} 个 Key</span>
          </div>
          <div className="panel mt-4 flex flex-wrap items-center gap-2 p-3">
            <button className="btn" onClick={setFilteredUpstreamSelection}>
              {filteredUpstreamRows.length > 0 && filteredUpstreamRows.every((row: any) => selectedUpstreamIds.includes(row.id)) ? <CheckSquare size={16} /> : <Square size={16} />}
              选择当前筛选
            </button>
            <span className="text-sm muted">多选后显示批量操作</span>
          </div>
          {selectedUpstreamIds.length > 0 && (
            <div className="bulk-bar">
              <div className="font-semibold">已选择 {selectedUpstreamIds.length} 个上游 Key</div>
              <button className="btn" onClick={() => bulkUpstream('test')}>批量测试</button>
              <button className="btn" onClick={() => bulkUpstream('enable')}>批量启用</button>
              <button className="btn" onClick={() => bulkUpstream('disable')}>批量禁用</button>
              <button className="btn" onClick={() => bulkUpstream('reset')}>重置失效</button>
              <button className="btn" onClick={() => bulkUpstream('clearError')}>清除错误</button>
              <button className="btn btn-danger" onClick={() => bulkUpstream('delete')}>批量删除</button>
              <button className="btn" onClick={() => setSelectedUpstreamIds([])}>取消选择</button>
            </div>
          )}
          <DataTable
            title="上游 Key 池"
            rows={filteredUpstreamRows}
            columns={['name', 'keyPreview', 'poolStatus', 'dailyTokenLimit', 'dailyTokenUsed', 'failCount', 'lastUsedAt', 'cooldownUntil']}
            renderAction={(row: any) => (
              <div className="flex gap-2">
                <button className="btn" onClick={() => toggleUpstreamSelection(row.id)}>
                  {selectedUpstreamIds.includes(row.id) ? <CheckSquare size={15} /> : <Square size={15} />}
                </button>
                <button className="btn" onClick={() => testUpstreamKey(row.id)}>测试</button>
                <button className="btn" onClick={() => editUpstreamKey(row)}><Pencil size={15} />编辑</button>
                {row.status === 'ACTIVE' ? (
                  <button className="btn" onClick={() => disableUpstreamKey(row.id)}><Ban size={15} />禁用</button>
                ) : (
                  <button className="btn" onClick={() => enableUpstreamKey(row.id)}><RefreshCw size={15} />启用</button>
                )}
                <button className="btn" onClick={() => deleteUpstreamKey(row.id)}><Trash2 size={15} />删除</button>
              </div>
            )}
          />
          <DataTable
            title="上游健康监控（近 24 小时）"
            rows={(upstreamHealth.data ?? []).map((row: any) => ({
              keyName: row.name,
              preview: row.keyPreview,
              channel: row.channel?.name,
              state: formatStatus(row.status),
              requests: row.requests24h,
              failures: row.failures24h,
              failureRate: `${(Number(row.failureRate24h ?? 0) * 100).toFixed(1)}%`,
              avgLatency: row.avgLatencyMs ? `${row.avgLatencyMs}ms` : '',
              recentError: row.lastError,
              lastUsed: row.lastUsedAt,
            }))}
            columns={['keyName', 'preview', 'channel', 'state', 'requests', 'failures', 'failureRate', 'avgLatency', 'recentError', 'lastUsed']}
          />
        </>
      )}

      {section === 'models' && (
        <>
          <AdminForms mode="models" refresh={() => [models.reload(), channels.reload(), dashboard.reload()]} users={users.data ?? []} models={models.data ?? []} channels={channels.data ?? []} />
          <DataTable
            title="模型"
            rows={models.data ?? []}
            columns={['name', 'vendor', 'inputPricePerM', 'outputPricePerM', 'enabled']}
            renderAction={(row: any) => (
              <button className="btn" onClick={() => disableModel(row.id)}>
                <Trash2 size={15} />下线
              </button>
            )}
          />
          <DataTable
            title="渠道"
            rows={channels.data ?? []}
            columns={['name', 'type', 'baseUrl', 'priority', 'enabled']}
            renderAction={(row: any) => (
              <div className="flex gap-2">
                <button className="btn" onClick={() => testChannel(row.id)}>测试</button>
                <button className="btn" onClick={() => disableChannel(row.id)}>
                  <Trash2 size={15} />禁用
                </button>
              </div>
            )}
          />
        </>
      )}

      {section === 'usage' && (
        <DataTable title="使用日志" rows={adminUsage.data ?? []} columns={['userId', 'requestType', 'modelName', 'inputTokens', 'outputTokens', 'amount', 'status', 'upstreamKeyName', 'fallbackReason', 'createdAt']} />
      )}

      {section === 'audit' && (
        <>
          <div className="panel mt-4 p-3">
            <div className="grid grid-cols-[1fr_1fr_auto] gap-3">
              <input className="input" placeholder="按动作筛选，例如 wallet.adjust" value={auditAction} onChange={(event) => setAuditAction(event.target.value)} />
              <input className="input" placeholder="按目标 ID 筛选" value={auditTarget} onChange={(event) => setAuditTarget(event.target.value)} />
              <button className="btn" onClick={() => downloadJson(auditLogs.data ?? [], 'audit-logs.json')}>导出审计</button>
            </div>
          </div>
          <DataTable title="审计日志" rows={(auditLogs.data ?? []).map((row: any) => ({ ...row, actorEmail: row.actor?.email }))} columns={['actorEmail', 'action', 'target', 'metadata', 'createdAt']} />
        </>
      )}

      {section === 'settings' && (
        <div className="grid grid-cols-3 gap-3">
          <Metric label="测试充值" value={runtimeConfig.data?.enableTestRecharge ? '开启' : '关闭'} />
          <Metric label="测试充值上限" value={money(runtimeConfig.data?.testRechargeMax)} />
          <Metric label="管理模式" value="独立后台" />
        </div>
      )}
      {editingUpstreamKey && <EditUpstreamKeyDialog upstreamKey={editingUpstreamKey} onClose={() => setEditingUpstreamKey(null)} onSave={submitEditUpstreamKey} />}
    </View>
  );
}

function EditUpstreamKeyDialog({ upstreamKey, onClose, onSave }: { upstreamKey: any; onClose: () => void; onSave: (values: { name: string; dailyTokenLimit: string }) => void }) {
  const [name, setName] = useState(upstreamKey.name ?? '');
  const [dailyTokenLimit, setDailyTokenLimit] = useState(upstreamKey.dailyTokenLimit ? String(upstreamKey.dailyTokenLimit) : '');
  return (
    <div className="dialog-backdrop fixed inset-0 z-50 grid place-items-center bg-black/45 p-4">
      <form
        className="dialog-panel w-full max-w-md overflow-hidden rounded-lg bg-[var(--panel)] text-[var(--text)] shadow-[var(--shadow)]"
        onSubmit={(event) => {
          event.preventDefault();
          onSave({ name: name.trim(), dailyTokenLimit: dailyTokenLimit.trim() });
        }}
      >
        <div className="flex items-center justify-between border-b px-6 py-5" style={{ borderColor: 'var(--line)' }}>
          <h2 className="text-xl font-bold">编辑上游 Key</h2>
          <button type="button" className="icon-close" onClick={onClose}><X size={18} /></button>
        </div>
        <div className="grid gap-4 px-6 py-5">
          <label className="block text-sm">
            名称
            <input className="input mt-2" value={name} onChange={(event) => setName(event.target.value)} autoFocus required />
          </label>
          <label className="block text-sm">
            每日 token 上限
            <input className="input mt-2" inputMode="numeric" placeholder="留空表示不限" value={dailyTokenLimit} onChange={(event) => setDailyTokenLimit(event.target.value)} />
          </label>
          <p className="text-xs muted">仅用于本地测试和调度保护，不会读取 OpenAI 官方余额。</p>
        </div>
        <div className="flex justify-end gap-3 border-t px-6 py-4" style={{ borderColor: 'var(--line)' }}>
          <button className="btn" type="button" onClick={onClose}>取消</button>
          <button className="btn btn-primary" type="submit">保存</button>
        </div>
      </form>
    </div>
  );
}

function AdminUserDetail({ userId, detail, onClose, onToggleKey }: { userId: string; detail: any; onClose: () => void; onToggleKey: (row: any) => void }) {
  const [tab, setTab] = useState('overview');
  const apiKeys = useLoad(`/api/admin/users/${userId}/api-keys`);
  const usage = useLoad(`/api/admin/users/${userId}/usage-logs?take=100`);
  const wallet = useLoad(`/api/admin/users/${userId}/wallet-transactions`);
  const audit = useLoad(`/api/admin/users/${userId}/audit-logs`);
  const user = detail?.user;
  const walletRows = (detail?.walletTransactions ?? []).map((row: any) => ({ ...row, actorEmail: row.actor?.email }));
  if (!user) {
    return (
      <div className="fixed inset-0 z-50 bg-black/40">
        <div className="ml-auto h-full w-full max-w-6xl overflow-y-auto bg-[var(--bg)] p-5 shadow-[var(--shadow)]">
          <div className="flex items-center justify-between">
            <div className="font-bold">用户详情</div>
            <button className="btn" onClick={onClose}>关闭</button>
          </div>
          <div className="mt-3 muted">加载中...</div>
        </div>
      </div>
    );
  }
  return (
    <div className="fixed inset-0 z-50 bg-black/40">
      <div className="ml-auto h-full w-full max-w-6xl overflow-y-auto bg-[var(--bg)] p-5 shadow-[var(--shadow)]">
        <div className="mb-4 flex items-center justify-between">
          <div>
            <div className="text-lg font-bold">{user.email}</div>
            <div className="text-sm muted">{user.role} / {user.status}</div>
          </div>
          <button className="btn" onClick={onClose}>关闭</button>
        </div>
        <div className="mb-4 flex gap-2 border-b" style={{ borderColor: 'var(--line)' }}>
          {[
            ['overview', '概览'],
            ['keys', 'API Key'],
            ['usage', '使用记录'],
            ['wallet', '余额流水'],
            ['audit', '审计记录'],
          ].map(([id, label]) => (
            <button key={id} className={`px-3 py-2 text-sm ${tab === id ? 'border-b-2 border-[var(--brand)] text-[var(--brand-text)]' : 'muted'}`} onClick={() => setTab(id)}>
              {label}
            </button>
          ))}
        </div>
        {tab === 'overview' && (
          <>
            <div className="grid grid-cols-4 gap-3">
              <Metric label="当前余额" value={money(user.balance)} />
              <Metric label="今日消费" value={money(detail.todayUsage?._sum?.amount)} />
              <Metric label="累计消费" value={money(detail.totalUsage?._sum?.amount)} />
              <Metric label="累计请求" value={detail.totalUsage?._count ?? 0} />
            </div>
            <div className="mt-4 grid gap-3 md:grid-cols-3">
              <InfoTile title="用户名" value={user.name ?? ''} />
              <InfoTile title="注册时间" value={format(user.createdAt)} />
              <InfoTile title="更新时间" value={format(user.updatedAt)} />
            </div>
          </>
        )}
        {tab === 'keys' && (
          <DataTable
            title="该用户 API Key"
            rows={(apiKeys.data ?? detail.apiKeys ?? []).map((row: any) => ({ ...row, projectName: row.project?.name ?? '' }))}
            columns={['name', 'projectName', 'keyPreview', 'status', 'quotaLimit', 'quotaUsed', 'ipRestrictionEnabled', 'rpmLimit', 'tpmLimit', 'expiresAt', 'lastUsedAt', 'createdAt']}
            renderAction={(row: any) => <button className="btn" onClick={() => onToggleKey(row)}>{row.status === 'ACTIVE' ? '禁用' : '启用'}</button>}
          />
        )}
        {tab === 'usage' && (
          <DataTable title="使用记录" rows={usage.data ?? detail.recentUsage ?? []} columns={['createdAt', 'apiKeyName', 'requestType', 'modelName', 'inputTokens', 'outputTokens', 'totalTokens', 'amount', 'upstreamKeyName', 'status', 'errorMessage', 'clientIp', 'userAgent']} />
        )}
        {tab === 'wallet' && (
          <DataTable title="余额流水" rows={(wallet.data ?? walletRows).map((row: any) => ({ ...row, actorEmail: row.actor?.email ?? row.actorEmail }))} columns={['createdAt', 'type', 'amount', 'balanceAfter', 'actorEmail', 'remark', 'refId']} />
        )}
        {tab === 'audit' && (
          <DataTable title="审计记录" rows={(audit.data ?? []).map((row: any) => ({ ...row, actorEmail: row.actor?.email }))} columns={['createdAt', 'actorEmail', 'action', 'target', 'metadata']} />
        )}
      </div>
    </div>
  );
}

function AdminForms({ mode = 'all', refresh, users, models, channels }: { mode?: 'all' | 'models' | 'upstream' | 'wallet'; refresh: () => void; users: any[]; models: any[]; channels: any[] }) {
  const [model, setModel] = useState({ name: 'gpt-5.5', displayName: 'GPT-5.5', vendor: 'OpenAI-Compatible', inputPricePerM: '5', outputPricePerM: '30' });
  const [channel, setChannel] = useState({ name: 'OpenAI Compatible', baseUrl: 'https://api.openai.com', apiKey: '', priority: '100' });
  const [upstreamKey, setUpstreamKey] = useState({ channelId: '', name: 'OpenAI Key', apiKey: '', dailyTokenLimit: '' });
  const [bind, setBind] = useState({ modelId: '', channelId: '', upstreamModelName: '' });
  const [wallet, setWallet] = useState({ userId: '', amount: '10', remark: '手动加余额' });

  async function submit(path: string, body: any) {
    await api(path, { method: 'POST', body: JSON.stringify(body) });
    refresh();
  }

  useEffect(() => {
    if (!bind.modelId && models[0]) setBind((value) => ({ ...value, modelId: models[0].id, upstreamModelName: models[0].name }));
    if (!bind.channelId && channels[0]) setBind((value) => ({ ...value, channelId: channels[0].id }));
    if (!upstreamKey.channelId && channels[0]) setUpstreamKey((value) => ({ ...value, channelId: channels[0].id }));
    if (!wallet.userId && users[0]) setWallet((value) => ({ ...value, userId: users[0].id }));
  }, [models, channels, users, bind.modelId, bind.channelId, upstreamKey.channelId, wallet.userId]);

  return (
    <div className="my-4 grid grid-cols-4 gap-3">
      {(mode === 'all' || mode === 'models') && (
        <MiniForm title="新增模型" onSubmit={() => submit('/api/admin/models', model)}>
          <Input value={model.name} onChange={(name: string) => setModel({ ...model, name })} placeholder="模型名" />
          <Input value={model.inputPricePerM} onChange={(inputPricePerM: string) => setModel({ ...model, inputPricePerM })} placeholder="输入价格/1M" />
          <Input value={model.outputPricePerM} onChange={(outputPricePerM: string) => setModel({ ...model, outputPricePerM })} placeholder="输出价格/1M" />
        </MiniForm>
      )}
      {(mode === 'all' || mode === 'models') && (
        <MiniForm title="新增渠道" onSubmit={() => submit('/api/admin/channels', channel)}>
          <Input value={channel.name} onChange={(name: string) => setChannel({ ...channel, name })} placeholder="渠道名" />
          <Input value={channel.baseUrl} onChange={(baseUrl: string) => setChannel({ ...channel, baseUrl })} placeholder="Base URL" />
          <Input value={channel.apiKey} onChange={(apiKey: string) => setChannel({ ...channel, apiKey })} placeholder="上游 API Key" />
        </MiniForm>
      )}
      {(mode === 'all' || mode === 'upstream') && (
        <MiniForm title="新增上游 Key" onSubmit={() => submit('/api/admin/upstream-keys', upstreamKey)}>
          <Select value={upstreamKey.channelId} onChange={(channelId: string) => setUpstreamKey({ ...upstreamKey, channelId })} options={channels.map((c) => [c.id, c.name])} />
          <Input value={upstreamKey.name} onChange={(name: string) => setUpstreamKey({ ...upstreamKey, name })} placeholder="Key 名称" />
          <Input value={upstreamKey.apiKey} onChange={(apiKey: string) => setUpstreamKey({ ...upstreamKey, apiKey })} placeholder="OpenAI API Key" />
          <Input value={upstreamKey.dailyTokenLimit} onChange={(dailyTokenLimit: string) => setUpstreamKey({ ...upstreamKey, dailyTokenLimit })} placeholder="每日 token 上限，可空" />
        </MiniForm>
      )}
      {(mode === 'all' || mode === 'models') && (
        <MiniForm title="绑定模型渠道" onSubmit={() => api(`/api/admin/models/${bind.modelId}/channels`, { method: 'PATCH', body: JSON.stringify(bind) }).then(refresh)}>
          <Select value={bind.modelId} onChange={(modelId: string) => setBind({ ...bind, modelId })} options={models.map((m) => [m.id, m.name])} />
          <Select value={bind.channelId} onChange={(channelId: string) => setBind({ ...bind, channelId })} options={channels.map((c) => [c.id, c.name])} />
          <Input value={bind.upstreamModelName} onChange={(upstreamModelName: string) => setBind({ ...bind, upstreamModelName })} placeholder="上游模型名" />
        </MiniForm>
      )}
      {(mode === 'all' || mode === 'wallet') && (
        <MiniForm title="用户加余额" onSubmit={() => submit(`/api/admin/users/${wallet.userId}/wallet/adjust`, wallet)}>
          <Select value={wallet.userId} onChange={(userId: string) => setWallet({ ...wallet, userId })} options={users.map((u) => [u.id, u.email])} />
          <Input value={wallet.amount} onChange={(amount: string) => setWallet({ ...wallet, amount })} placeholder="金额" />
          <Input value={wallet.remark} onChange={(remark: string) => setWallet({ ...wallet, remark })} placeholder="备注" />
        </MiniForm>
      )}
    </div>
  );
}

function View({ title, children, action, onReload }: any) {
  return (
    <>
      <div className="mb-4 flex items-center justify-between">
        <h1 className="text-xl font-bold">{title}</h1>
        <div className="flex gap-2">
          {action}
          {onReload && (
            <button className="btn" onClick={onReload}>
              <RefreshCw size={16} />刷新
            </button>
          )}
        </div>
      </div>
      {children}
    </>
  );
}

function DataTable({ title, rows, columns, renderAction }: any) {
  const safeRows = rows ?? [];
  const [query, setQuery] = useState('');
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(() => {
    if (typeof window === 'undefined') return 10;
    const stored = Number(window.localStorage.getItem('gateway_table_page_size') ?? 10);
    return [10, 20, 50].includes(stored) ? stored : 10;
  });
  const filteredRows = useMemo(() => {
    const keyword = query.trim().toLowerCase();
    if (!keyword) return safeRows;
    return safeRows.filter((row: any) =>
      columns.some((column: string) => String(format(row[column])).toLowerCase().includes(keyword))
    );
  }, [safeRows, columns, query]);
  const totalPages = Math.max(1, Math.ceil(filteredRows.length / pageSize));
  const visibleRows = filteredRows.slice((page - 1) * pageSize, page * pageSize);

  useEffect(() => {
    if (typeof window !== 'undefined') window.localStorage.setItem('gateway_table_page_size', String(pageSize));
    setPage(1);
  }, [pageSize, query]);

  useEffect(() => {
    if (page > totalPages) setPage(totalPages);
  }, [page, totalPages]);

  return (
    <div className="panel mt-4 overflow-hidden">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b px-4 py-3" style={{ borderColor: 'var(--line)' }}>
        <div>
          <div className="text-sm font-bold">{title}</div>
          <div className="mt-1 text-xs muted">共 {filteredRows.length} 条</div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <label className="table-search">
            <Search size={15} />
            <input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="搜索表格" />
          </label>
          <select className="input h-9 min-h-9 w-24" value={pageSize} onChange={(event) => setPageSize(Number(event.target.value))}>
            {[10, 20, 50].map((size) => <option key={size} value={size}>{size}/页</option>)}
          </select>
        </div>
      </div>
      <div className="overflow-auto">
        <table className="w-full min-w-[760px] border-collapse text-sm">
          <thead>
            <tr>
              {columns.map((column: string) => <th className="border-b px-4 py-2 text-left muted" style={{ borderColor: 'var(--line)' }} key={column}>{column}</th>)}
              {renderAction && <th className="border-b px-4 py-2 text-left muted" style={{ borderColor: 'var(--line)' }}>操作</th>}
            </tr>
          </thead>
          <tbody>
            {visibleRows.map((row: any) => (
              <tr key={row.id ?? JSON.stringify(row)}>
                {columns.map((column: string) => <td className="border-b px-4 py-2" style={{ borderColor: 'var(--line)' }} key={column}>{format(row[column])}</td>)}
                {renderAction && <td className="border-b px-4 py-2" style={{ borderColor: 'var(--line)' }}>{renderAction(row)}</td>}
              </tr>
            ))}
            {visibleRows.length === 0 && (
              <tr>
                <td className="px-4 py-12 text-center" colSpan={columns.length + (renderAction ? 1 : 0)}>
                  <div className="mx-auto grid max-w-xs place-items-center gap-2">
                    <Search size={24} color="var(--muted)" />
                    <div className="font-medium">暂无匹配数据</div>
                    <div className="text-xs muted">{query ? '换个关键词再试。' : '当前列表还没有数据。'}</div>
                  </div>
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
      <div className="flex items-center justify-between border-t px-4 py-3 text-sm" style={{ borderColor: 'var(--line)' }}>
        <span className="muted">第 {page} / {totalPages} 页</span>
        <div className="flex gap-2">
          <button className="btn" disabled={page <= 1} onClick={() => setPage((value) => Math.max(1, value - 1))}>
            <ChevronLeft size={15} />上一页
          </button>
          <button className="btn" disabled={page >= totalPages} onClick={() => setPage((value) => Math.min(totalPages, value + 1))}>
            下一页<ChevronRight size={15} />
          </button>
        </div>
      </div>
    </div>
  );
}

function SecretBox({ secret }: { secret: string }) {
  return (
    <div className="panel mb-4 p-4">
      <div className="mb-2 text-sm font-bold">完整 Key 只展示一次</div>
      <div className="flex gap-2">
        <input className="input font-mono" readOnly value={secret} />
        <button className="btn" onClick={() => navigator.clipboard.writeText(secret).then(() => showToast('已复制完整 Key', 'success'))}><Copy size={16} />复制</button>
      </div>
    </div>
  );
}

function MiniForm({ title, children, onSubmit }: any) {
  const [submitting, setSubmitting] = useState(false);
  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    if (submitting) return;
    setSubmitting(true);
    try {
      await onSubmit();
      showToast(`${title}已保存`, 'success');
    } catch (error: any) {
      showToast(`${title}失败`, 'error', error?.message ?? '请求失败');
    } finally {
      setSubmitting(false);
    }
  }
  return (
    <form className="panel p-3" onSubmit={handleSubmit}>
      <div className="mb-3 text-sm font-bold">{title}</div>
      <div className="grid gap-2">{children}</div>
      <button className="btn btn-primary mt-3 w-full" type="submit" disabled={submitting}>
        {submitting ? '保存中...' : '保存'}
      </button>
    </form>
  );
}

function Input({ value, onChange, placeholder }: any) {
  return <input className="input" value={value} placeholder={placeholder} onChange={(event) => onChange(event.target.value)} />;
}

function Select({ value, onChange, options }: any) {
  return (
    <select className="input" value={value} onChange={(event) => onChange(event.target.value)}>
      <option value="">请选择</option>
      {options.map(([id, label]: string[]) => <option key={id} value={id}>{label}</option>)}
    </select>
  );
}

function Metric({ label, value }: any) {
  return (
    <div className="panel p-4">
      <div className="text-sm muted">{label}</div>
      <div className="mt-2 text-2xl font-bold">{value}</div>
    </div>
  );
}

function useLoad(path: string) {
  const [data, setData] = useState<any>(null);
  const [tick, setTick] = useState(0);
  useEffect(() => {
    if (!path) {
      setData(null);
      return;
    }
    api(path).then(setData).catch(() => setData(null));
  }, [path, tick]);
  return useMemo(() => ({ data, reload: () => setTick((value) => value + 1) }), [data]);
}

function money(value: any) {
  const number = Number(value ?? 0);
  return `¥${number.toFixed(2)}`;
}

function defaultDateInput(offsetDays: number) {
  const date = new Date();
  date.setDate(date.getDate() + offsetDays);
  date.setMinutes(date.getMinutes() - date.getTimezoneOffset());
  return date.toISOString().slice(0, 16);
}

function upstreamKeyPoolStatus(row: any) {
  if (row.status === 'DISABLED') return { key: 'disabled', label: '禁用' };
  if (['EXHAUSTED', 'ERROR', 'COOLDOWN'].includes(row.status)) return { key: 'invalid', label: '已失效' };
  if (row.status === 'ACTIVE' && row.lastUsedAt) return { key: 'used', label: '已用' };
  return { key: 'standby', label: '待用' };
}

function formatStatus(status: string) {
  const map: Record<string, string> = {
    ACTIVE: '可用',
    DISABLED: '禁用',
    DELETED: '已删除',
    EXHAUSTED: '额度失效',
    ERROR: '错误',
    COOLDOWN: '冷却中',
    SUCCESS: '成功',
    FAILED: '失败',
    PARTIAL: '中断',
  };
  return map[status] ?? status;
}

function format(value: any) {
  if (value === null || value === undefined) return '';
  if (typeof value === 'boolean') return value ? '是' : '否';
  if (typeof value === 'object') return JSON.stringify(value);
  if (typeof value === 'string' && value.includes('T')) return value.replace('T', ' ').slice(0, 19);
  return String(value);
}

function downloadJson(data: any, filename: string) {
  const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  link.click();
  URL.revokeObjectURL(url);
}

function pickStableDefaultModel(models: any[] = []) {
  const names = models.map((model) => model.name);
  return ['gpt-5.5', 'gpt-5.4', 'gpt-5.4-mini', 'gpt-5.4-nano'].find((name) => names.includes(name)) ?? names.find((name) => /^gpt[-\w.]*$/i.test(name)) ?? 'gpt-5.5';
}

function buildKeySnippets(tool: string, os: string, rootUrl: string, baseUrl: string, apiKey: string, model: string) {
  const codexDir = os === 'windows' ? '%USERPROFILE%\\.codex' : '~/.codex';
  const claudeDir = os === 'windows' ? '%USERPROFILE%\\.claude' : '~/.claude';
  const opencodeDir = os === 'windows' ? '%APPDATA%\\opencode' : '~/.config/opencode';
  const codexConfig = `model_provider = "loucer-api"
model = "${model}"
model_reasoning_effort = "high"
disable_response_storage = true
network_access = "enabled"

[model_providers.loucer-api]
name = "loucer-api"
base_url = "${baseUrl}"
wire_api = "responses"
requires_openai_auth = true`;
  const codexAuth = JSON.stringify({ OPENAI_API_KEY: apiKey }, null, 2);
  const websocketConfig = `provider = "loucer-api"
base_url = "${baseUrl}"
api_key = "${apiKey}"
model = "${model}"
transport = "websocket"`;
  const claudeSettings = JSON.stringify({
    env: {
      ANTHROPIC_BASE_URL: baseUrl,
      ANTHROPIC_AUTH_TOKEN: apiKey,
      ANTHROPIC_MODEL: model,
    },
  }, null, 2);
  const opencodeConfig = JSON.stringify({
    provider: {
      'loucer-api': {
        npm: '@ai-sdk/openai-compatible',
        name: 'loucer-api',
        options: { baseURL: baseUrl, apiKey },
        models: { [model]: {} },
      },
    },
    model: `loucer-api/${model}`,
  }, null, 2);

  if (tool === 'claude') return [{ path: `${claudeDir}\\settings.json`.replaceAll('\\', os === 'windows' ? '\\' : '/'), text: claudeSettings }];
  if (tool === 'opencode') return [{ path: `${opencodeDir}\\opencode.json`.replaceAll('\\', os === 'windows' ? '\\' : '/'), text: opencodeConfig }];
  if (tool === 'codex-ws') return [{ path: `${codexDir}\\provider.toml`.replaceAll('\\', os === 'windows' ? '\\' : '/'), text: websocketConfig }];
  return [
    { path: `${codexDir}\\config.toml`.replaceAll('\\', os === 'windows' ? '\\' : '/'), text: codexConfig },
    { path: `${codexDir}\\auth.json`.replaceAll('\\', os === 'windows' ? '\\' : '/'), text: codexAuth },
  ];
}

function buildCcSwitchLink(baseUrl: string, apiKey: string, model: string, app: 'codex' | 'claude' | 'gemini' = 'codex') {
  const endpoint = baseUrl.replace(/\/+$/, '');
  const usageScript = `({
    request: {
      url: "${endpoint}/models",
      method: "GET",
      headers: { "Authorization": "Bearer {{apiKey}}" }
    },
    extractor: function(response) {
      return {
        isValid: Array.isArray(response?.data),
        remaining: null,
        unit: "models"
      };
    }
  })`;
  const params = new URLSearchParams({
    resource: 'provider',
    app,
    name: 'loucer-api',
    homepage: endpoint,
    endpoint,
    apiKey,
    model,
    configFormat: 'json',
    usageEnabled: 'true',
    usageScript: base64JsonText(usageScript),
    usageAutoInterval: '30',
  });
  return `ccswitch://v1/import?${params.toString()}`;
}

function openCcSwitch(link: string) {
  try {
    window.open(link, '_self');
    window.setTimeout(() => {
      if (document.hasFocus()) showToast('未检测到 CCS 响应', 'info', '请确认已安装并启动 CC Switch，并允许浏览器打开 ccswitch:// 链接。');
    }, 500);
  } catch {
    showToast('无法打开 CCS 导入链接', 'error', '请确认已安装 CC Switch。');
  }
}

function base64JsonText(text: string) {
  const bytes = new TextEncoder().encode(text);
  let binary = '';
  bytes.forEach((byte) => { binary += String.fromCharCode(byte); });
  return btoa(binary);
}
