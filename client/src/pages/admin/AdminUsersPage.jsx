import { useEffect, useState } from 'react';
import { Shield } from 'lucide-react';
import { adminApi } from '../../api/client.js';
import { useAuth } from '../../context/AuthContext.jsx';
import { useToast } from '../../context/ToastContext.jsx';
import StatusBadge from '../../components/StatusBadge.jsx';
import { TableSkeleton } from '../../components/LoadingState.jsx';
import ErrorState from '../../components/ErrorState.jsx';
import { formatDateTime, ROLE_LABELS } from '../../utils/format.js';

export default function AdminUsersPage() {
  const { user: currentUser } = useAuth();
  const toast = useToast();

  const [reloadTick, setReloadTick] = useState(0);
  const [state, setState] = useState({ loadedTick: -1, items: [], error: '' });
  const [updatingId, setUpdatingId] = useState(null);

  useEffect(() => {
    const controller = new AbortController();
    let cancelled = false;

    (async () => {
      try {
        const res = await adminApi.users(controller.signal);
        if (!cancelled) {
          setState({
            loadedTick: reloadTick,
            items: Array.isArray(res?.items) ? res.items : [],
            error: '',
          });
        }
      } catch (err) {
        if (cancelled || err?.name === 'AbortError') return;
        setState((prev) => ({
          ...prev,
          loadedTick: reloadTick,
          error: err.message || 'Không thể tải danh sách tài khoản.',
        }));
      }
    })();

    return () => {
      cancelled = true;
      controller.abort();
    };
  }, [reloadTick]);

  const loading = state.loadedTick !== reloadTick;
  const users = state.items;
  const error = state.error;
  const loadUsers = () => setReloadTick((n) => n + 1);

  const handleUpdateUser = async (targetUser, patch) => {
    setUpdatingId(String(targetUser.user_id));
    try {
      const res = await adminApi.updateUser(targetUser.user_id, patch);
      const updated = res?.user;
      if (updated) {
        setState((prev) => ({
          ...prev,
          items: prev.items.map((u) =>
            String(u.user_id) === String(updated.user_id) ? updated : u,
          ),
        }));
      } else {
        loadUsers();
      }
      toast.success(`Đã cập nhật tài khoản ${targetUser.email}.`);
    } catch (err) {
      toast.error(err.message || 'Không thể cập nhật tài khoản.');
    } finally {
      setUpdatingId(null);
    }
  };

  return (
    <div className="lux-enter space-y-6">
      <div className="border-b border-border pb-5">
        <p className="text-[11px] font-medium tracking-[0.2em] text-bronze-text uppercase">
          Phân quyền hệ thống · Chỉ dành cho ADMIN
        </p>
        <div className="mt-1 flex flex-wrap items-end justify-between gap-2">
          <h1 className="font-serif text-3xl font-medium text-ink sm:text-4xl">
            Quản lý tài khoản
          </h1>
          <p className="tabular-nums text-xs tracking-[0.12em] text-muted uppercase">
            {users.length} tài khoản
          </p>
        </div>
      </div>

      <div className="flex items-start gap-2.5 border border-bronze/45 bg-cream px-4 py-3 text-xs text-muted-strong">
        <Shield className="mt-0.5 h-4 w-4 shrink-0 text-bronze-text" aria-hidden="true" />
        <p>
          Mọi thay đổi vai trò hoặc trạng thái khóa tài khoản có hiệu lực tức thì trên toàn hệ thống.
          Để bảo vệ an toàn vận hành, bạn không thể tự khóa/hạ quyền chính mình hoặc vô hiệu hóa quản
          trị viên hoạt động cuối cùng.
        </p>
      </div>

      {loading ? (
        <TableSkeleton rows={6} cols={6} />
      ) : error ? (
        <ErrorState message={error} onRetry={() => loadUsers()} />
      ) : (
        <div className="overflow-x-auto border border-border bg-canvas">
          <table className="w-full min-w-[780px] text-left text-xs">
            <thead className="border-b border-border bg-alabaster text-[11px] tracking-[0.1em] text-muted uppercase">
              <tr>
                <th className="px-4 py-3 font-medium">ID</th>
                <th className="px-4 py-3 font-medium">Họ tên / Email</th>
                <th className="px-4 py-3 font-medium">Số điện thoại</th>
                <th className="px-4 py-3 font-medium">Ngày tạo</th>
                <th className="px-4 py-3 font-medium">Vai trò</th>
                <th className="px-4 py-3 font-medium">Trạng thái</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border-subtle">
              {users.map((row) => {
                const isSelf = String(row.user_id) === String(currentUser?.user_id);
                const isBusy = updatingId === String(row.user_id);
                return (
                  <tr key={row.user_id} className="hover:bg-alabaster/50">
                    <td className="tabular-nums px-4 py-3 text-muted">#{row.user_id}</td>
                    <td className="px-4 py-3">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-medium text-ink">{row.full_name}</span>
                        {isSelf && (
                          <span className="border border-bronze/50 bg-cream px-1.5 py-0.5 text-[10px] font-medium text-bronze-text uppercase">
                            Tài khoản của bạn
                          </span>
                        )}
                      </div>
                      <p className="text-[11px] text-muted">{row.email}</p>
                    </td>
                    <td className="tabular-nums px-4 py-3 text-muted-strong">
                      {row.phone || '—'}
                    </td>
                    <td className="tabular-nums px-4 py-3 text-muted-strong">
                      {formatDateTime(row.created_at)}
                    </td>
                    <td className="px-4 py-3">
                      <label htmlFor={`role-${row.user_id}`} className="sr-only">
                        Vai trò của {row.email}
                      </label>
                      <select
                        id={`role-${row.user_id}`}
                        disabled={isSelf || isBusy}
                        value={row.role}
                        onChange={(e) => handleUpdateUser(row, { role: e.target.value })}
                        className="h-8 border border-border bg-canvas px-2 text-xs font-medium text-ink disabled:bg-alabaster disabled:text-muted"
                      >
                        {Object.entries(ROLE_LABELS).map(([roleKey, roleLabel]) => (
                          <option key={roleKey} value={roleKey}>
                            {roleLabel} ({roleKey})
                          </option>
                        ))}
                      </select>
                    </td>
                    <td className="px-4 py-3">
                      <button
                        type="button"
                        disabled={isSelf || isBusy}
                        onClick={() => handleUpdateUser(row, { is_active: !row.is_active })}
                        title={
                          isSelf
                            ? 'Không thể tự vô hiệu hóa tài khoản đang đăng nhập'
                            : 'Nhấn để bật / khóa tài khoản'
                        }
                        className="disabled:opacity-60"
                      >
                        <StatusBadge type="active" status={row.is_active} />
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
