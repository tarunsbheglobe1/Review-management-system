"use client";

import { useState } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import {
  UserCog, Plus, Pencil, Trash2, KeyRound, CheckCircle2,
  Loader2, X, Eye, EyeOff, ShieldCheck, ShieldOff,
} from "lucide-react";
import { superAdminApi } from "@/lib/api";
import { useSuperAdminStore } from "@/store/superAdminStore";
import { toast } from "sonner";

interface Admin {
  id: string; name: string; email: string;
  isActive: boolean; lastLogin: string | null; createdAt: string;
}

const inputCls = "w-full px-4 py-2.5 bg-slate-50 dark:bg-slate-900 border border-slate-300 dark:border-slate-600 rounded-xl text-slate-900 dark:text-white text-sm placeholder-slate-300 dark:placeholder-slate-600 focus:outline-none focus:ring-2 focus:ring-red-500/40 focus:border-red-500/50 transition";

function PasswordField({ label, value, onChange, placeholder }: { label: string; value: string; onChange: (v: string) => void; placeholder?: string }) {
  const [show, setShow] = useState(false);
  return (
    <div>
      <label className="block text-xs font-medium text-slate-500 dark:text-slate-400 mb-1.5">{label}</label>
      <div className="relative">
        <input type={show ? "text" : "password"} value={value} onChange={e => onChange(e.target.value)}
          placeholder={placeholder || "••••••••"}
          className={inputCls + " pr-10"} />
        <button type="button" onClick={() => setShow(s => !s)} className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 dark:text-slate-500 hover:text-slate-600 dark:hover:text-slate-300">
          {show ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
        </button>
      </div>
    </div>
  );
}

function Modal({ title, onClose, children }: { title: string; onClose: () => void; children: React.ReactNode }) {
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm p-4">
      <div className="bg-white dark:bg-slate-800 border border-slate-100 dark:border-slate-700 rounded-2xl w-full max-w-md shadow-2xl">
        <div className="flex items-center justify-between px-6 py-4 border-b border-slate-100 dark:border-slate-700">
          <h3 className="text-base font-semibold text-slate-900 dark:text-white">{title}</h3>
          <button onClick={onClose} className="p-1 rounded-lg text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-700 transition">
            <X className="w-4 h-4" />
          </button>
        </div>
        <div className="p-6 space-y-4">{children}</div>
      </div>
    </div>
  );
}

export default function AdminsPage() {
  const qc = useQueryClient();
  const { superAdmin } = useSuperAdminStore();

  // Modals
  const [showCreate,        setShowCreate]        = useState(false);
  const [editTarget,        setEditTarget]        = useState<Admin | null>(null);
  const [resetTarget,       setResetTarget]       = useState<Admin | null>(null);
  const [changeMyPwTarget,  setChangeMyPwTarget]  = useState(false);
  const [deleteTarget,      setDeleteTarget]      = useState<Admin | null>(null);

  // Form state
  const [createForm, setCreateForm] = useState({ name: "", email: "", password: "" });
  const [editForm,   setEditForm]   = useState({ name: "", email: "" });
  const [resetPw,    setResetPw]    = useState("");
  const [myPw,       setMyPw]       = useState({ current: "", next: "", confirm: "" });

  const { data, isLoading } = useQuery({
    queryKey: ["sa-admins"],
    queryFn: async () => (await superAdminApi.getAdmins()).data.data as Admin[],
  });
  const admins = data ?? [];

  const invalidate = () => qc.invalidateQueries({ queryKey: ["sa-admins"] });

  const createMut = useMutation({
    mutationFn: () => superAdminApi.createAdmin(createForm),
    onSuccess: () => { toast.success("Admin account created"); setShowCreate(false); setCreateForm({ name: "", email: "", password: "" }); invalidate(); },
    onError: (e: any) => toast.error(e?.response?.data?.error || "Failed to create admin"),
  });

  const updateMut = useMutation({
    mutationFn: () => superAdminApi.updateAdmin(editTarget!.id, editForm),
    onSuccess: () => { toast.success("Admin updated"); setEditTarget(null); invalidate(); },
    onError: (e: any) => toast.error(e?.response?.data?.error || "Failed to update"),
  });

  const toggleMut = useMutation({
    mutationFn: (a: Admin) => superAdminApi.updateAdmin(a.id, { isActive: !a.isActive }),
    onSuccess: () => { toast.success("Status updated"); invalidate(); },
    onError: (e: any) => toast.error(e?.response?.data?.error || "Failed to update status"),
  });

  const resetMut = useMutation({
    mutationFn: () => superAdminApi.resetAdminPassword(resetTarget!.id, resetPw),
    onSuccess: () => { toast.success("Password reset"); setResetTarget(null); setResetPw(""); },
    onError: (e: any) => toast.error(e?.response?.data?.error || "Failed to reset password"),
  });

  const changeMyMut = useMutation({
    mutationFn: () => superAdminApi.changeMyPassword(myPw.current, myPw.next),
    onSuccess: () => { toast.success("Password changed"); setChangeMyPwTarget(false); setMyPw({ current: "", next: "", confirm: "" }); },
    onError: (e: any) => toast.error(e?.response?.data?.error || "Failed to change password"),
  });

  const deleteMut = useMutation({
    mutationFn: () => superAdminApi.deleteAdmin(deleteTarget!.id),
    onSuccess: () => { toast.success("Admin deleted"); setDeleteTarget(null); invalidate(); },
    onError: (e: any) => toast.error(e?.response?.data?.error || "Failed to delete"),
  });

  const openEdit = (a: Admin) => { setEditTarget(a); setEditForm({ name: a.name, email: a.email }); };

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold text-slate-900 dark:text-white flex items-center gap-2">
            <UserCog className="w-6 h-6 text-red-400" /> Admin Accounts
          </h1>
          <p className="text-sm text-slate-500 dark:text-slate-400 mt-1">Manage Super Admin accounts and passwords</p>
        </div>
        <div className="flex gap-2">
          <button onClick={() => setChangeMyPwTarget(true)}
            className="flex items-center gap-2 px-4 py-2 text-sm font-medium bg-slate-100 dark:bg-slate-700 hover:bg-slate-300 dark:hover:bg-slate-600 text-slate-700 dark:text-slate-200 rounded-xl border border-slate-300 dark:border-slate-600 transition">
            <KeyRound className="w-4 h-4" /> Change My Password
          </button>
          <button onClick={() => setShowCreate(true)}
            className="flex items-center gap-2 px-4 py-2 text-sm font-semibold bg-red-600 hover:bg-red-700 text-white rounded-xl transition shadow">
            <Plus className="w-4 h-4" /> New Admin
          </button>
        </div>
      </div>

      {/* Table */}
      <div className="bg-white dark:bg-slate-800 border border-slate-100 dark:border-slate-700 rounded-2xl overflow-hidden">
        {isLoading ? (
          <div className="flex items-center justify-center py-16 text-slate-500 dark:text-slate-400">
            <Loader2 className="w-5 h-5 animate-spin mr-2" /> Loading…
          </div>
        ) : (
          <table className="w-full">
            <thead>
              <tr className="border-b border-slate-100 dark:border-slate-700 text-xs font-medium text-slate-500 dark:text-slate-400 uppercase tracking-wider">
                <th className="px-6 py-3 text-left">Name</th>
                <th className="px-6 py-3 text-left">Email</th>
                <th className="px-6 py-3 text-left">Status</th>
                <th className="px-6 py-3 text-left">Last Login</th>
                <th className="px-6 py-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-700">
              {admins.map(a => {
                const isSelf = a.id === superAdmin?.id;
                return (
                  <tr key={a.id} className="hover:bg-slate-100 dark:hover:bg-slate-750 transition-colors">
                    <td className="px-6 py-4">
                      <div className="flex items-center gap-3">
                        <div className="w-8 h-8 rounded-full bg-gradient-to-br from-red-500 to-orange-600 flex items-center justify-center text-white text-xs font-bold flex-shrink-0">
                          {a.name.charAt(0).toUpperCase()}
                        </div>
                        <div>
                          <p className="text-sm font-medium text-slate-900 dark:text-white">{a.name}</p>
                          {isSelf && <span className="text-[10px] text-red-400 font-medium">You</span>}
                        </div>
                      </div>
                    </td>
                    <td className="px-6 py-4 text-sm text-slate-600 dark:text-slate-300 font-mono">{a.email}</td>
                    <td className="px-6 py-4">
                      <span className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-medium ${
                        a.isActive ? "bg-green-100 text-green-700 border border-green-300 dark:bg-green-900/30 dark:text-green-400 dark:border-green-700/40"
                                   : "bg-slate-100 dark:bg-slate-700 text-slate-500 dark:text-slate-400 border border-slate-300 dark:border-slate-600"
                      }`}>
                        {a.isActive ? <CheckCircle2 className="w-3 h-3" /> : <X className="w-3 h-3" />}
                        {a.isActive ? "Active" : "Inactive"}
                      </span>
                    </td>
                    <td className="px-6 py-4 text-sm text-slate-500 dark:text-slate-400">
                      {a.lastLogin ? new Date(a.lastLogin).toLocaleString() : "Never"}
                    </td>
                    <td className="px-6 py-4">
                      <div className="flex items-center justify-end gap-1">
                        <button onClick={() => openEdit(a)} title="Edit"
                          className="p-2 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-700 text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white transition">
                          <Pencil className="w-3.5 h-3.5" />
                        </button>
                        <button onClick={() => setResetTarget(a)} title="Reset Password"
                          className="p-2 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-700 text-slate-500 dark:text-slate-400 hover:text-amber-400 transition">
                          <KeyRound className="w-3.5 h-3.5" />
                        </button>
                        <button onClick={() => toggleMut.mutate(a)} disabled={isSelf || toggleMut.isPending} title={a.isActive ? "Deactivate" : "Activate"}
                          className="p-2 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-700 text-slate-500 dark:text-slate-400 hover:text-violet-400 transition disabled:opacity-30">
                          {a.isActive ? <ShieldOff className="w-3.5 h-3.5" /> : <ShieldCheck className="w-3.5 h-3.5" />}
                        </button>
                        <button onClick={() => setDeleteTarget(a)} disabled={isSelf} title="Delete"
                          className="p-2 rounded-lg hover:bg-red-900/30 text-slate-500 dark:text-slate-400 hover:text-red-400 transition disabled:opacity-30">
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })}
              {admins.length === 0 && (
                <tr><td colSpan={5} className="px-6 py-16 text-center text-slate-400 dark:text-slate-500">No admin accounts found</td></tr>
              )}
            </tbody>
          </table>
        )}
      </div>

      {/* Create Modal */}
      {showCreate && (
        <Modal title="Create Admin Account" onClose={() => setShowCreate(false)}>
          <div>
            <label className="block text-xs font-medium text-slate-500 dark:text-slate-400 mb-1.5">Full Name *</label>
            <input className={inputCls} placeholder="John Smith" value={createForm.name} onChange={e => setCreateForm(f => ({ ...f, name: e.target.value }))} />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-500 dark:text-slate-400 mb-1.5">Email *</label>
            <input type="email" className={inputCls} placeholder="admin@eglobe.com" value={createForm.email} onChange={e => setCreateForm(f => ({ ...f, email: e.target.value }))} />
          </div>
          <PasswordField label="Password *" value={createForm.password} onChange={v => setCreateForm(f => ({ ...f, password: v }))} placeholder="Min 8 characters" />
          <div className="flex gap-3 pt-2">
            <button onClick={() => createMut.mutate()} disabled={createMut.isPending || !createForm.name || !createForm.email || createForm.password.length < 8}
              className="flex-1 flex items-center justify-center gap-2 py-2.5 bg-red-600 hover:bg-red-700 text-white rounded-xl text-sm font-semibold transition disabled:opacity-40">
              {createMut.isPending ? <Loader2 className="w-4 h-4 animate-spin" /> : <Plus className="w-4 h-4" />}
              {createMut.isPending ? "Creating…" : "Create Account"}
            </button>
            <button onClick={() => setShowCreate(false)} className="px-4 py-2.5 rounded-xl border border-slate-300 dark:border-slate-600 text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white text-sm transition">Cancel</button>
          </div>
        </Modal>
      )}

      {/* Edit Modal */}
      {editTarget && (
        <Modal title="Edit Admin" onClose={() => setEditTarget(null)}>
          <div>
            <label className="block text-xs font-medium text-slate-500 dark:text-slate-400 mb-1.5">Full Name</label>
            <input className={inputCls} value={editForm.name} onChange={e => setEditForm(f => ({ ...f, name: e.target.value }))} />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-500 dark:text-slate-400 mb-1.5">Email</label>
            <input type="email" className={inputCls} value={editForm.email} onChange={e => setEditForm(f => ({ ...f, email: e.target.value }))} />
          </div>
          <div className="flex gap-3 pt-2">
            <button onClick={() => updateMut.mutate()} disabled={updateMut.isPending}
              className="flex-1 flex items-center justify-center gap-2 py-2.5 bg-violet-600 hover:bg-violet-700 text-white rounded-xl text-sm font-semibold transition disabled:opacity-40">
              {updateMut.isPending ? <Loader2 className="w-4 h-4 animate-spin" /> : null} Save Changes
            </button>
            <button onClick={() => setEditTarget(null)} className="px-4 py-2.5 rounded-xl border border-slate-300 dark:border-slate-600 text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white text-sm transition">Cancel</button>
          </div>
        </Modal>
      )}

      {/* Reset Password Modal (for other admins) */}
      {resetTarget && (
        <Modal title={`Reset Password — ${resetTarget.name}`} onClose={() => { setResetTarget(null); setResetPw(""); }}>
          <p className="text-sm text-slate-500 dark:text-slate-400">Set a new password for <span className="text-slate-900 dark:text-white font-medium">{resetTarget.email}</span>.</p>
          <PasswordField label="New Password" value={resetPw} onChange={setResetPw} placeholder="Min 8 characters" />
          <div className="flex gap-3 pt-2">
            <button onClick={() => resetMut.mutate()} disabled={resetMut.isPending || resetPw.length < 8}
              className="flex-1 flex items-center justify-center gap-2 py-2.5 bg-amber-600 hover:bg-amber-700 text-white rounded-xl text-sm font-semibold transition disabled:opacity-40">
              {resetMut.isPending ? <Loader2 className="w-4 h-4 animate-spin" /> : <KeyRound className="w-4 h-4" />}
              {resetMut.isPending ? "Resetting…" : "Reset Password"}
            </button>
            <button onClick={() => { setResetTarget(null); setResetPw(""); }} className="px-4 py-2.5 rounded-xl border border-slate-300 dark:border-slate-600 text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white text-sm transition">Cancel</button>
          </div>
        </Modal>
      )}

      {/* Change My Password Modal */}
      {changeMyPwTarget && (
        <Modal title="Change My Password" onClose={() => { setChangeMyPwTarget(false); setMyPw({ current: "", next: "", confirm: "" }); }}>
          <PasswordField label="Current Password" value={myPw.current} onChange={v => setMyPw(p => ({ ...p, current: v }))} />
          <PasswordField label="New Password" value={myPw.next} onChange={v => setMyPw(p => ({ ...p, next: v }))} placeholder="Min 8 characters" />
          <PasswordField label="Confirm New Password" value={myPw.confirm} onChange={v => setMyPw(p => ({ ...p, confirm: v }))} />
          {myPw.next && myPw.confirm && myPw.next !== myPw.confirm && (
            <p className="text-xs text-red-400">Passwords do not match</p>
          )}
          <div className="flex gap-3 pt-2">
            <button onClick={() => changeMyMut.mutate()}
              disabled={changeMyMut.isPending || !myPw.current || myPw.next.length < 8 || myPw.next !== myPw.confirm}
              className="flex-1 flex items-center justify-center gap-2 py-2.5 bg-red-600 hover:bg-red-700 text-white rounded-xl text-sm font-semibold transition disabled:opacity-40">
              {changeMyMut.isPending ? <Loader2 className="w-4 h-4 animate-spin" /> : <KeyRound className="w-4 h-4" />}
              {changeMyMut.isPending ? "Saving…" : "Change Password"}
            </button>
            <button onClick={() => { setChangeMyPwTarget(false); setMyPw({ current: "", next: "", confirm: "" }); }} className="px-4 py-2.5 rounded-xl border border-slate-300 dark:border-slate-600 text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white text-sm transition">Cancel</button>
          </div>
        </Modal>
      )}

      {/* Delete Confirmation */}
      {deleteTarget && (
        <Modal title="Delete Admin Account" onClose={() => setDeleteTarget(null)}>
          <p className="text-sm text-slate-600 dark:text-slate-300">Are you sure you want to delete <span className="text-slate-900 dark:text-white font-semibold">{deleteTarget.name}</span> ({deleteTarget.email})?</p>
          <p className="text-xs text-red-400">This action cannot be undone.</p>
          <div className="flex gap-3 pt-2">
            <button onClick={() => deleteMut.mutate()} disabled={deleteMut.isPending}
              className="flex-1 flex items-center justify-center gap-2 py-2.5 bg-red-600 hover:bg-red-700 text-white rounded-xl text-sm font-semibold transition disabled:opacity-40">
              {deleteMut.isPending ? <Loader2 className="w-4 h-4 animate-spin" /> : <Trash2 className="w-4 h-4" />}
              {deleteMut.isPending ? "Deleting…" : "Delete Account"}
            </button>
            <button onClick={() => setDeleteTarget(null)} className="px-4 py-2.5 rounded-xl border border-slate-300 dark:border-slate-600 text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white text-sm transition">Cancel</button>
          </div>
        </Modal>
      )}
    </div>
  );
}
