'use client'
import { useState } from 'react';

export default function ChangePassword({ roomId }: { roomId: string }) {
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);

  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    if (password !== confirmPassword) return setMessage({ ok: false, text: 'รหัสผ่านทั้งสองช่องไม่ตรงกัน' });
    setBusy(true);
    try {
      const res = await fetch(`/api/rooms/${roomId}/admin`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ password }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'เปลี่ยนรหัสไม่สำเร็จ');
      setPassword('');
      setConfirmPassword('');
      setMessage({ ok: true, text: 'เปลี่ยนรหัสจัดการแล้ว' });
    } catch (err: any) {
      setMessage({ ok: false, text: err.message });
    } finally {
      setBusy(false);
    }
  };

  const input = 'text-sm px-3 py-1.5 rounded-md border border-slate-200 bg-white outline-none focus:border-indigo-500 flex-1 min-w-40';

  return (
    <form onSubmit={save} className="mt-4 p-4 bg-slate-50 rounded-xl border border-slate-200">
      <h4 className="font-bold text-slate-900 mb-2">ตั้ง / เปลี่ยนรหัสจัดการห้อง</h4>
      <div className="flex flex-wrap gap-2">
        <input type="password" autoComplete="new-password" value={password} onChange={(e) => setPassword(e.target.value)} placeholder="รหัสใหม่ (อย่างน้อย 6 ตัว)" className={input} />
        <input type="password" autoComplete="new-password" value={confirmPassword} onChange={(e) => setConfirmPassword(e.target.value)} placeholder="ยืนยันรหัสใหม่" className={input} />
        <button type="submit" disabled={busy || !password} className="text-sm bg-indigo-50 text-indigo-700 px-3 py-1.5 rounded-md font-bold hover:bg-indigo-100 disabled:opacity-50">
          {busy ? 'กำลังบันทึก...' : 'บันทึกรหัส'}
        </button>
      </div>
      {message && <p className={`text-sm font-bold mt-2 ${message.ok ? 'text-green-600' : 'text-red-600'}`}>{message.text}</p>}
    </form>
  );
}
