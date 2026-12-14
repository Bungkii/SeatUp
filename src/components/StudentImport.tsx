'use client'
import { useEffect, useRef, useState } from 'react';

// แยก CSV แบบรองรับเครื่องหมายคำพูดและเครื่องหมาย , ภายในช่อง
function parseCSV(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = '';
  let inQuotes = false;
  const src = text.replace(/^﻿/, '');

  for (let i = 0; i < src.length; i++) {
    const ch = src[i];
    if (inQuotes) {
      if (ch === '"' && src[i + 1] === '"') { cell += '"'; i++; }
      else if (ch === '"') inQuotes = false;
      else cell += ch;
    } else if (ch === '"') inQuotes = true;
    else if (ch === ',') { row.push(cell); cell = ''; }
    else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && src[i + 1] === '\n') i++;
      row.push(cell); cell = '';
      if (row.some((c) => c.trim() !== '')) rows.push(row);
      row = [];
    } else cell += ch;
  }
  row.push(cell);
  if (row.some((c) => c.trim() !== '')) rows.push(row);
  return rows;
}

// รูปแบบชีต: เลขประจำตัว | เลขที่ | คำนำหน้า | ชื่อ | นามสกุล | ชื่อเล่น
// แถวหัวตาราง (กี่แถวก็ได้) ถูกข้าม เพราะช่องแรกไม่ใช่ตัวเลข
export function rowsToStudents(rows: string[][], className: string) {
  return rows
    .map((r) => r.map((c) => c.trim()))
    .filter((r) => /^\d+$/.test(r[0] || ''))
    .map((r) => {
      const [studentId, studentNo = '', prefix = '', firstName = '', lastName = '', nickname = ''] = r;
      return {
        student_id: studentId,
        student_no: studentNo,
        full_name: firstName ? `${prefix}${firstName} ${lastName}`.trim() : '',
        nickname,
        class_name: className.trim(),
      };
    });
}

// Excel ภาษาไทยมักบันทึก CSV เป็น Windows-874 ส่วน Google Sheets เป็น UTF-8
async function readText(file: File) {
  const buffer = await file.arrayBuffer();
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(buffer);
  } catch {
    return new TextDecoder('windows-874').decode(buffer);
  }
}

export default function StudentImport({ roomId }: { roomId: string }) {
  const [count, setCount] = useState<number | null>(null);
  const [busy, setBusy] = useState(false);
  const [className, setClassName] = useState('');
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  const fetchCount = async () => {
    try {
      const res = await fetch(`/api/students?roomId=${roomId}`);
      if (res.ok) setCount((await res.json()).count);
    } catch {}
  };

  useEffect(() => { fetchCount(); }, [roomId]);

  const downloadTemplate = () => {
    const csv = '\uFEFFเลขประจำตัว,เลขที่,คำนำหน้า,ชื่อ,นามสกุล,ชื่อเล่น\n10001,1,ด.ช.,สมชาย,ใจดี,ชาย\n10002,2,ด.ญ.,สมหญิง,รักเรียน,หญิง\n';
    const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }));
    const a = document.createElement('a');
    a.href = url;
    a.download = 'ตัวอย่างรายชื่อนักเรียน.csv';
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleFile = async (file: File) => {
    setMessage(null);
    setBusy(true);
    try {
      const students = rowsToStudents(parseCSV(await readText(file)), className);
      if (students.length === 0) throw new Error('ไม่พบแถวที่ช่องแรกเป็นเลขประจำตัว');

      const res = await fetch('/api/students', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ room_id: roomId, students }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'นำเข้าไม่สำเร็จ');

      setMessage({
        ok: true,
        text: `นำเข้าสำเร็จ ${data.imported} รายการ${data.skipped ? ` (ข้าม ${data.skipped} แถวที่ข้อมูลไม่ครบ)` : ''}`,
      });
      fetchCount();
    } catch (e: any) {
      setMessage({ ok: false, text: e.message || 'นำเข้าไม่สำเร็จ' });
    } finally {
      setBusy(false);
      if (fileRef.current) fileRef.current.value = '';
    }
  };

  return (
    <div className="mt-4 p-4 bg-slate-50 rounded-xl border border-slate-200">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h4 className="font-bold text-slate-900">ทะเบียนนักเรียนของห้องนี้</h4>
          <p className="text-xs text-slate-500">
            {count === null ? 'กำลังโหลด...' : count === 0
              ? 'ยังไม่มีข้อมูล — ตอนนี้ผู้จองกรอกรหัสอะไรก็ได้'
              : `มีนักเรียน ${count} คน — ผู้จองต้องใช้รหัสที่อยู่ในทะเบียน`}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <input
            type="text"
            value={className}
            onChange={(e) => setClassName(e.target.value)}
            placeholder="ชั้น/ห้อง (ถ้ามี)"
            className="text-sm w-36 px-3 py-1.5 rounded-md border border-slate-200 bg-white outline-none focus:border-indigo-500"
          />
          <button onClick={downloadTemplate} className="text-sm bg-white text-slate-700 px-3 py-1.5 rounded-md font-bold border border-slate-200 hover:bg-slate-100">
            โหลดไฟล์ตัวอย่าง
          </button>
          <button
            onClick={() => fileRef.current?.click()}
            disabled={busy}
            className="text-sm bg-indigo-50 text-indigo-700 px-3 py-1.5 rounded-md font-bold hover:bg-indigo-100 disabled:opacity-50"
          >
            {busy ? 'กำลังนำเข้า...' : 'นำเข้า CSV'}
          </button>
          <input
            ref={fileRef}
            type="file"
            accept=".csv,text/csv"
            className="hidden"
            onChange={(e) => { const f = e.target.files?.[0]; if (f) handleFile(f); }}
          />
        </div>
      </div>
      <p className="text-xs text-slate-400 mt-2">คอลัมน์: เลขประจำตัว, เลขที่, คำนำหน้า, ชื่อ, นามสกุล, ชื่อเล่น — เลขประจำตัวที่ซ้ำจะถูกอัปเดตทับ</p>
      {message && (
        <p className={`text-sm font-bold mt-2 ${message.ok ? 'text-green-600' : 'text-red-600'}`}>{message.text}</p>
      )}
    </div>
  );
}
