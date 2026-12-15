'use client'
import { useEffect, useState } from 'react';
import dynamic from 'next/dynamic';
import { motion, AnimatePresence } from 'framer-motion';

import StudentImport from '@/components/StudentImport';
import ChangePassword from '@/components/ChangePassword';

const ClassroomCanvas = dynamic(() => import('@/components/ClassroomCanvas'), { ssr: false });

export default function RoomEditor({ room, onDataChange, onGoHome }: { room: any, onDataChange: () => Promise<void>, onGoHome?: () => void }) {
  const [bookings, setBookings] = useState<any[]>([]);
  const [activeTab, setActiveTab] = useState<'dashboard' | 'editor'>('editor');
  const [showMobileMenu, setShowMobileMenu] = useState(false);
  
  // แปลงเวลา ISO เป็น Format สำหรับ input datetime-local (YYYY-MM-DDTHH:mm)
  const getLocalDatetime = (isoString?: string) => {
    if (!isoString) return '';
    const date = new Date(isoString);
    if (isNaN(date.getTime())) return '';
    const tzOffset = date.getTimezoneOffset() * 60000;
    return new Date(date.getTime() - tzOffset).toISOString().slice(0, 16);
  };
  const [startTime, setStartTime] = useState<string>(getLocalDatetime(room.start_time));
  const [endTime, setEndTime] = useState<string>(getLocalDatetime(room.end_time));

  // 1. ฟังก์ชันดึงข้อมูลผู้จอง
  const fetchBookings = async () => {
    try {
      const res = await fetch(`/api/bookings?roomId=${room.id}&detail=1`);
      if (res.ok) {
        const data = await res.json();
        setBookings(data || []);
      }
    } catch (err) {
      console.error('Failed to fetch bookings', err);
    }
  };

  useEffect(() => {
    fetchBookings();

    // Polling เพื่ออัปเดตรายชื่อผู้จองแบบ Live (ทุก 2.5 วินาที)
    const interval = setInterval(() => {
      fetchBookings();
    }, 2500);

    return () => clearInterval(interval);
  }, [room.id]);

  // ปรับ parameter ให้เป็น any เพื่อรับค่าจาก Canvas
  const handleSave = async (updatedData: any, renames?: { from: string; to: string }[]) => {
    try {
      const res = await fetch(`/api/rooms/${room.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ layout_config: updatedData, renames }),
      });

      if (!res.ok) {
        const errData = await res.json();
        throw new Error(errData.error || 'Failed to save layout');
      }
      await onDataChange();
      if (renames?.length) fetchBookings();
    } catch (error: any) {
      alert('เกิดข้อผิดพลาด: ' + error.message);
    }
  };

  // ฟังก์ชันบันทึกเวลาเปิดจอง
  const handleSaveTime = async () => {
    try {
      let startTimestamp = null;
      if (startTime) {
        startTimestamp = new Date(startTime).toISOString();
      }

      let endTimestamp = null;
      if (endTime) {
        endTimestamp = new Date(endTime).toISOString();
      }

      const res = await fetch(`/api/rooms/${room.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ start_time: startTimestamp, end_time: endTimestamp }),
      });

      if (!res.ok) {
        const errData = await res.json();
        throw new Error(errData.error || 'Failed to save time');
      }

      alert('บันทึกเวลาสำเร็จ!');
      await onDataChange();
    } catch (error: any) {
      alert('เกิดข้อผิดพลาด: ' + error.message);
    }
  };

  // ฟังก์ชันยกเลิกเวลาเปิดจอง
  const handleClearTime = async () => {
    try {
      const res = await fetch(`/api/rooms/${room.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ start_time: null, end_time: null }),
      });

      if (!res.ok) {
        const errData = await res.json();
        throw new Error(errData.error || 'Failed to clear time');
      }

      setStartTime('');
      setEndTime('');
      alert('ยกเลิกการตั้งเวลาเรียบร้อยแล้ว!');
      await onDataChange();
    } catch (error: any) {
      alert('เกิดข้อผิดพลาด: ' + error.message);
    }
  };

  // 2. ฟังก์ชันยกเลิกการจองโดย Admin
  const handleDeleteBooking = async (bookingId: string) => {
    if (!confirm('ยืนยันที่จะยกเลิกการจองของโต๊ะนี้ใช่หรือไม่?')) return;
    
    try {
      const res = await fetch(`/api/bookings/${bookingId}`, {
        method: 'DELETE',
      });
      if (!res.ok) {
        const data = await res.json();
        alert('ลบไม่สำเร็จ: ' + (data.error || 'Unknown error'));
      } else {
        fetchBookings();
      }
    } catch (e: any) {
      alert('ลบไม่สำเร็จ: ' + e.message);
    }
  };

  // 3. ฟังก์ชันส่งออก CSV
  const handleExportCSV = () => {
    if (bookings.length === 0) {
      alert('ไม่มีข้อมูลผู้จองให้ส่งออกครับ');
      return;
    }

    const headers = ['ลำดับ', 'โต๊ะ', 'เลขประจำตัว', 'เลขที่', 'ชื่อ-นามสกุล', 'ชื่อเล่น', 'ชั้น/ห้อง', 'วันที่จอง'];
    const esc = (v: any) => `"${String(v ?? '').replace(/"/g, '""')}"`;
    const csvRows = [headers.join(',')];

    bookings.forEach((b, index) => {
      const date = new Date(b.created_at).toLocaleString('th-TH');
      const name = b.student_full_name || b.user_name;
      // ใส่ ="..." เพื่อให้ Excel ไม่ตัดเลข 0 นำหน้าของรหัสประจำตัว
      const sid = b.student_id ? `="${String(b.student_id).replace(/"/g, '')}"` : '';
      csvRows.push([index + 1, esc(b.desk_id), sid, esc(b.student_no), esc(name), esc(b.student_nickname), esc(b.student_class), esc(date)].join(','));
    });

    const csvContent = "data:text/csv;charset=utf-8,\uFEFF" + csvRows.join('\n');
    const encodedUri = encodeURI(csvContent);
    const link = document.createElement("a");
    link.setAttribute("href", encodedUri);
    link.setAttribute("download", `รายชื่อผู้จอง_${room.name}.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  // ย้ายที่นั่งของผู้ที่จองแล้ว
  const [movingId, setMovingId] = useState<string | null>(null);
  const [moveTarget, setMoveTarget] = useState('');

  const freeDesks = (room.layout_config || [])
    .filter((d: any) => !d.isObject && !d.isReserved && !bookings.some(b => b.desk_id === d.label))
    .map((d: any) => d.label as string)
    .sort((a: string, b: string) => a.localeCompare(b, 'th', { numeric: true }));

  const handleMoveBooking = async (bookingId: string) => {
    if (!moveTarget) return;
    try {
      const res = await fetch(`/api/bookings/${bookingId}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ desk_id: moveTarget }),
      });
      const data = await res.json();
      if (!res.ok) {
        alert('ย้ายที่นั่งไม่สำเร็จ: ' + (data.error || 'Unknown error'));
      } else {
        setMovingId(null);
        setMoveTarget('');
      }
      fetchBookings();
    } catch (e: any) {
      alert('ย้ายที่นั่งไม่สำเร็จ: ' + e.message);
    }
  };

  // 4. ฟังก์ชันบันทึกชื่อการยืนยันหลังการจอง
  const handleConfirmName = async (bookingId: string) => {
    const name = prompt('กรุณากรอกชื่อการยืนยัน (เช่น ชื่อกิจกรรมหรือรหัสอ้างอิง)');
    if (!name) return;
    try {
      const res = await fetch(`/api/bookings/${bookingId}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ confirmation_name: name }),
      });
      if (!res.ok) {
        const data = await res.json();
        alert('บันทึกชื่อการยืนยันไม่สำเร็จ: ' + (data.error || 'Unknown error'));
      } else {
        fetchBookings();
      }
    } catch (e: any) {
      alert('บันทึกชื่อการยืนยันไม่สำเร็จ: ' + e.message);
    }
  };

  // 5. ฟังก์ชันเพิ่ม Zone (แบ่งโซน) สำหรับห้อง
  const handleAddZone = async () => {
    const zoneName = prompt('ชื่อโซน (เช่น "เวที", "ประตู", "หน้าจอ")');
    if (!zoneName) return;
    const condition = prompt('เงื่อนไขสำหรับโซนนี้ (ใส่ข้อความอธิบาย)');
    try {
      const res = await fetch('/api/zones', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          room_id: room.id,
          zone_name: zoneName,
          condition_text: condition,
        }),
      });
      if (!res.ok) {
        const data = await res.json();
        alert('เพิ่มโซนไม่สำเร็จ: ' + (data.error || 'Unknown error'));
      } else {
        fetchZones();
      }
    } catch (e: any) {
      alert('เพิ่มโซนไม่สำเร็จ: ' + e.message);
    }
  };

  const handleDeleteZone = async (zone: any) => {
    const used = (room.layout_config || []).filter((d: any) => d.zoneId === zone.id).length;
    const note = used > 0 ? `\nโต๊ะ ${used} ตัวที่อยู่ในโซนนี้จะกลายเป็นไม่ระบุโซน` : '';
    if (!confirm(`ลบโซน "${zone.zone_name}" ใช่หรือไม่?${note}`)) return;
    try {
      const res = await fetch(`/api/zones?id=${zone.id}`, { method: 'DELETE' });
      if (!res.ok) {
        const data = await res.json();
        alert('ลบโซนไม่สำเร็จ: ' + (data.error || 'Unknown error'));
        return;
      }
      await fetchZones();
      await onDataChange(); // โหลดผังใหม่ ให้โต๊ะที่เคยอยู่ในโซนนี้อัปเดตตาม
    } catch (e: any) {
      alert('ลบโซนไม่สำเร็จ: ' + e.message);
    }
  };

  // 6. ดึงรายการโซนของห้องนี้
  const [zones, setZones] = useState<any[]>([]);
  const fetchZones = async () => {
    try {
      const res = await fetch(`/api/zones?roomId=${room.id}`);
      if (res.ok) {
        const data = await res.json();
        setZones(data || []);
      }
    } catch (err) {
      console.error('โหลดโซนไม่สำเร็จ', err);
    }
  };

  useEffect(() => {
    if (room?.id) {
      fetchZones();
    }
  }, [room?.id]);

  const zonePanel = (
    <div className="mt-4 p-4 bg-slate-50 rounded-xl border border-slate-200">
      <div className="flex justify-between items-center mb-2">
        <h3 className="text-lg font-bold text-slate-800">โซน (Zones)</h3>
        <motion.button whileHover={{ scale: 1.05 }} whileTap={{ scale: 0.95 }} onClick={handleAddZone} className="text-sm bg-indigo-50 text-indigo-600 px-3 py-1 rounded-md hover:bg-indigo-100 font-bold">+ เพิ่มโซน</motion.button>
      </div>
      {zones.length === 0 ? (
        <p className="text-sm text-slate-500">ยังไม่มีโซนกำหนด</p>
      ) : (
        <ul className="text-sm text-slate-700 space-y-1">
          {zones.map(z => (
            <li key={z.id} className="flex items-start justify-between gap-2 py-1 border-b border-slate-100 last:border-0">
              <span><strong>{z.zone_name}</strong>: {z.condition_text || 'ไม่มีเงื่อนไข'}</span>
              <button onClick={() => handleDeleteZone(z)} className="shrink-0 text-xs text-slate-400 hover:text-red-600 hover:bg-red-50 px-2 py-1 rounded-md font-bold">ลบ</button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );

  return (
    <div className="flex-1 flex flex-col md:space-y-6 h-full relative">
      {/* โหมดมือถือ: ปุ่มลอยสำหรับเปิดเมนู Settings */}
      <div className="md:hidden absolute top-4 right-4 z-50 flex gap-2">
        <motion.button whileTap={{ scale: 0.9 }} onClick={() => setShowMobileMenu(true)} className="w-12 h-12 bg-white rounded-full shadow-lg border border-slate-200 flex items-center justify-center text-slate-900 focus:outline-none">
          <svg className="w-6 h-6" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 6h16M4 12h16M4 18h16" /></svg>
        </motion.button>
      </div>

      {/* เมนูสลับหน้า Dashboard / Editor */}
      <div className="hidden md:flex p-1.5 bg-slate-200/60 backdrop-blur-md rounded-full w-fit mx-auto md:mx-0 border border-slate-200/50 shadow-inner">
        <button 
          onClick={() => setActiveTab('dashboard')} 
          className={`px-6 md:px-8 py-2.5 rounded-full font-bold transition-all duration-300 text-sm md:text-base relative ${activeTab === 'dashboard' ? 'bg-white text-indigo-700 shadow-md shadow-slate-300/50 scale-100' : 'text-slate-500 hover:text-slate-800 hover:bg-slate-200/50'}`}
        >
          <span className="flex items-center gap-2 relative z-10">
            <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 19v-6a2 2 0 00-2-2H5a2 2 0 00-2 2v6a2 2 0 002 2h2a2 2 0 002-2zm0 0V9a2 2 0 012-2h2a2 2 0 012 2v10m-6 0a2 2 0 002 2h2a2 2 0 002-2m0 0V5a2 2 0 012-2h2a2 2 0 012 2v14a2 2 0 01-2 2h-2a2 2 0 01-2-2z" /></svg> Dashboard
          </span>
        </button>
        <button 
          onClick={() => setActiveTab('editor')} 
          className={`px-6 md:px-8 py-2.5 rounded-full font-bold transition-all duration-300 text-sm md:text-base relative ${activeTab === 'editor' ? 'bg-white text-indigo-700 shadow-md shadow-slate-300/50 scale-100' : 'text-slate-500 hover:text-slate-800 hover:bg-slate-200/50'}`}
        >
          <span className="flex items-center gap-2 relative z-10">
            <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M10.325 4.317c.426-1.756 2.924-1.756 3.35 0a1.724 1.724 0 002.573 1.066c1.543-.94 3.31.826 2.37 2.37a1.724 1.724 0 001.065 2.572c1.756.426 1.756 2.924 0 3.35a1.724 1.724 0 00-1.066 2.573c.94 1.543-.826 3.31-2.37 2.37a1.724 1.724 0 00-2.572 1.065c-.426 1.756-2.924 1.756-3.35 0a1.724 1.724 0 00-2.573-1.066c-1.543.94-3.31-.826-2.37-2.37a1.724 1.724 0 00-1.065-2.572c-1.756-.426-1.756-2.924 0-3.35a1.724 1.724 0 001.066-2.573c-.94-1.543.826-3.31 2.37-2.37.996.608 2.296.07 2.572-1.065z" /><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 12a3 3 0 11-6 0 3 3 0 016 0z" /></svg> Editor
          </span>
        </button>
      </div>

      <AnimatePresence mode="wait">
        {activeTab === 'editor' ? (
          /* ส่วนที่ 1: Editor จัดวางโต๊ะ */
          <motion.div 
            key="editor-tab"
            initial={{ opacity: 0, scale: 0.99 }}
            animate={{ opacity: 1, scale: 1 }}
            exit={{ opacity: 0, scale: 0.99 }}
            transition={{ duration: 0.25 }}
            className="bg-slate-50 md:bg-white md:p-8 rounded-none md:rounded-[2.5rem] shadow-none md:shadow-xl border-0 md:border border-indigo-100 flex flex-col flex-1 absolute inset-0 md:relative w-full h-full z-10"
          >
            <div className="hidden md:flex justify-between items-center mb-4 md:mb-6 px-4 md:px-0 pt-4 md:pt-0">
              <h3 className="text-lg font-bold text-slate-800 uppercase tracking-widest flex items-center gap-3">
                โหมดจัดวางโต๊ะเรียน
                <button 
                  onClick={() => {
                    navigator.clipboard.writeText(`${window.location.origin}/room/${room.join_code}`);
                    alert('คัดลอกลิ้งก์เรียบร้อยแล้ว');
                  }}
                  className="text-xs bg-indigo-50 text-indigo-600 hover:bg-indigo-100 px-3 py-1.5 rounded-md font-bold transition-colors flex items-center gap-1 cursor-pointer"
                >
                  <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M13.828 10.172a4 4 0 00-5.656 0l-4 4a4 4 0 105.656 5.656l1.102-1.101m-.758-4.899a4 4 0 005.656 0l4-4a4 4 0 00-5.656-5.656l-1.1 1.1" /></svg>
                  แชร์ลิ้งก์จอง
                </button>
              </h3>
              <div className="text-xs bg-amber-100 text-amber-700 px-3 py-1 rounded-full font-bold">
                EDITOR MODE
              </div>
            </div>
    
            {/* กล่องตั้งเวลาเปิดจอง */}
            <div className="hidden md:flex bg-slate-50 p-5 rounded-2xl border border-slate-200 mb-6 flex-col md:flex-row items-center gap-4 justify-between shadow-sm">
              <div className="flex-1 text-center md:text-left">
              <h4 className="font-bold text-slate-900 uppercase tracking-wide flex items-center gap-2 justify-center md:justify-start">
                <svg className="w-5 h-5 text-slate-500" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 8v4l3 3m6-3a9 9 0 11-18 0 9 9 0 0118 0z" /></svg> ตั้งเวลาเปิด-ปิดจอง
              </h4>
                <p className="text-xs text-slate-500 mt-1">ตั้งเวลาเพื่อบังคับให้ระบบล็อกแผนผังและสิ้นสุดการจองตามเวลา</p>
              </div>
              <div className="flex w-full md:w-auto items-center gap-2 flex-wrap justify-end">
                <div className="flex items-center gap-2 bg-white px-3 py-1 rounded-lg border border-slate-300">
                  <span className="text-xs font-bold text-slate-500 uppercase">เปิด</span>
                  <input
                    type="datetime-local"
                    value={startTime}
                    onChange={(e) => setStartTime(e.target.value)}
                    className="p-1 text-sm outline-none font-bold text-slate-700 bg-transparent"
                  />
                </div>
                <div className="flex items-center gap-2 bg-white px-3 py-1 rounded-lg border border-slate-300">
                  <span className="text-xs font-bold text-slate-500 uppercase">ปิด</span>
                  <input
                    type="datetime-local"
                    value={endTime}
                    onChange={(e) => setEndTime(e.target.value)}
                    className="p-1 text-sm outline-none font-bold text-slate-700 bg-transparent"
                  />
                </div>
                <button onClick={handleSaveTime} className="bg-slate-900 hover:bg-slate-800 text-white px-5 py-2.5 rounded-lg font-bold text-sm transition-colors uppercase tracking-wide shadow-sm">Save</button>
                {(startTime || endTime) && (
                  <button onClick={handleClearTime} className="bg-red-50 hover:bg-red-100 text-red-600 px-4 py-2.5 rounded-lg font-bold text-sm transition-colors uppercase tracking-wide border border-red-100">Clear</button>
                )}
              </div>
            </div>

            <ClassroomCanvas 
              initialLayout={room.layout_config} 
              bookings={bookings} 
              zones={zones}
              onSave={handleSave} 
              isReadOnly={false}  
            />
            
            <div className="hidden md:block mt-2 md:mt-6 text-center text-slate-400 text-xs md:text-sm pb-4 md:pb-0">
              * ระบบจะบันทึกแผนผังอัตโนมัติทุกครั้งที่มีการเปลี่ยนแปลง *
            </div>
          </motion.div>
        ) : (
          /* ส่วนที่ 2: Dashboard แสดงรายชื่อผู้จอง */
          <motion.div 
            key="dashboard-tab"
            initial={{ opacity: 0, scale: 0.99 }}
            animate={{ opacity: 1, scale: 1 }}
            exit={{ opacity: 0, scale: 0.99 }}
            transition={{ duration: 0.25 }}
            className="space-y-4 md:space-y-6 bg-slate-50 md:bg-transparent absolute inset-0 md:relative z-10 p-4 md:p-0 overflow-y-auto"
          >
            <div className="bg-white md:p-6 rounded-2xl border border-slate-200 flex flex-col shrink-0 overflow-hidden shadow-sm">
              <h3 className="text-lg font-black text-slate-900 uppercase tracking-wide mb-4 px-4 md:px-0 pt-4 md:pt-0">ภาพรวมแผนผัง</h3>
              <ClassroomCanvas 
                initialLayout={room.layout_config} 
                bookings={bookings}
                zones={zones}
                onSave={() => {}} 
                isReadOnly={true}  
              />
            </div>
            <div className="bg-white p-4 md:p-6 rounded-2xl border border-slate-200 shadow-sm mb-20 md:mb-0">
              <div className="flex justify-between items-center mb-4 md:mb-6">
                <div>
                  <h3 className="text-lg font-black text-slate-900 uppercase tracking-wide mb-1">รายชื่อผู้จอง</h3>
                  <p className="text-sm text-slate-500">ที่นั่งถูกจองแล้ว {bookings.length} / {room.layout_config?.length || 0} โต๊ะ</p>
                </div>
                <div className="flex items-center gap-2">
                  <motion.button whileHover={{ scale: 1.03 }} whileTap={{ scale: 0.97 }} onClick={handleExportCSV} className="text-sm bg-indigo-50 text-indigo-700 px-4 py-2 rounded-lg font-bold hover:bg-indigo-100 transition-colors shadow-sm uppercase flex items-center gap-1.5">
                    <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 16v1a3 3 0 003 3h10a3 3 0 003-3v-1m-4-4l-4 4m0 0l-4-4m4 4V4" /></svg> ส่งออก CSV
                  </motion.button>
                  <motion.button whileHover={{ scale: 1.03 }} whileTap={{ scale: 0.97 }} onClick={fetchBookings} className="text-sm bg-white text-slate-700 px-4 py-2 rounded-lg font-bold hover:bg-slate-50 transition-colors border border-slate-200 shadow-sm uppercase">
                    <span className="flex items-center gap-1.5">
                      <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 4v5h.582m15.356 2A8.001 8.001 0 004.582 9m0 0H9m11 11v-5h-.581m0 0a8.003 8.003 0 01-15.357-2m15.357 2H15" /></svg> รีเฟรชข้อมูล
                    </span>
                  </motion.button>
                </div>
              </div>
      
              {zonePanel}

              <StudentImport roomId={room.id} />

              <ChangePassword roomId={room.id} />

              {bookings.length === 0 ? (
                <div className="bg-slate-50 rounded-2xl p-10 text-center text-slate-400 font-bold mt-4">ยังไม่มีผู้จองที่นั่งในขณะนี้</div>
              ) : (
                <div className="overflow-x-auto mt-4">
                  <table className="w-full text-left border-collapse">
                    <thead className="bg-slate-50/80">
                      <tr className="border-b-2 border-slate-200 text-slate-500 text-xs uppercase tracking-widest">
                        <th className="p-4 font-bold">เวลาที่จอง</th>
                        <th className="p-4 font-bold">หมายเลขโต๊ะ</th>
                        <th className="p-4 font-bold">ชื่อ-นามสกุล</th>
                        <th className="p-4 font-bold">ชื่อยืนยัน</th>
                        <th className="p-4 font-bold text-right">จัดการ</th>
                      </tr>
                    </thead>
                    <tbody>
                      {bookings.map((b) => (
                        <tr key={b.id} className="border-b border-slate-100 hover:bg-slate-50 transition-colors group">
                          <td className="p-4 text-sm text-slate-500">{new Date(b.created_at).toLocaleString('th-TH')}</td>
                          <td className="p-4 font-bold text-slate-900">
                            {movingId === b.id ? (
                              <div className="flex items-center gap-1">
                                <select
                                  value={moveTarget}
                                  onChange={(e) => setMoveTarget(e.target.value)}
                                  className="text-sm border border-slate-300 rounded-md px-2 py-1 bg-white font-bold"
                                >
                                  <option value="">ย้ายไปที่...</option>
                                  {freeDesks.map((label: string) => <option key={label} value={label}>{label}</option>)}
                                </select>
                                <button onClick={() => handleMoveBooking(b.id)} disabled={!moveTarget} className="text-xs bg-slate-900 text-white px-2 py-1.5 rounded-md font-bold disabled:opacity-40">ตกลง</button>
                                <button onClick={() => { setMovingId(null); setMoveTarget(''); }} className="text-xs text-slate-500 px-2 py-1.5 rounded-md hover:bg-slate-100">ยกเลิก</button>
                              </div>
                            ) : b.desk_id}
                          </td>
                          <td className="p-4 font-medium text-slate-700">{b.user_name}</td>
                          <td className="p-4 text-sm text-slate-600">
                            {b.confirmation_name ? (
                              <span className="bg-green-100 text-green-800 px-2 py-1 rounded-full text-xs font-bold">{b.confirmation_name}</span>
                            ) : (
                              <button onClick={() => handleConfirmName(b.id)} className="text-xs bg-slate-100 text-slate-600 px-2 py-1 rounded hover:bg-slate-200">
                                + กำหนดชื่อ
                              </button>
                            )}
                          </td>
                          <td className="p-4 text-right whitespace-nowrap">
                            <button
                              onClick={() => { setMovingId(b.id); setMoveTarget(''); }}
                              className="text-slate-400 hover:text-indigo-600 hover:bg-indigo-50 px-3 py-1.5 rounded-md text-xs font-bold uppercase tracking-wider transition-all opacity-100 md:opacity-0 md:group-hover:opacity-100"
                            >
                              ย้าย
                            </button>
                            <button 
                              onClick={() => handleDeleteBooking(b.id)} 
                              className="text-slate-400 hover:text-red-600 hover:bg-red-50 px-3 py-1.5 rounded-md text-xs font-bold uppercase tracking-wider transition-all opacity-100 md:opacity-0 md:group-hover:opacity-100"
                            >
                              ยกเลิก
                            </button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Mobile Menu Popup */}
      <AnimatePresence>
        {showMobileMenu && (
          <motion.div 
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="md:hidden fixed inset-0 z-[100] flex items-end bg-slate-900/60 backdrop-blur-sm"
          >
            <motion.div 
              initial={{ y: '100%' }}
              animate={{ y: 0 }}
              exit={{ y: '100%' }}
              transition={{ type: 'spring', damping: 25, stiffness: 250 }}
              className="bg-white w-full rounded-t-3xl p-6 pb-10 shadow-[0_-10px_40px_rgba(0,0,0,0.1)] relative"
            >
              <div className="w-12 h-1.5 bg-slate-200 rounded-full mx-auto mb-6" />
              
              <button onClick={() => setShowMobileMenu(false)} className="absolute top-5 right-5 p-2 bg-slate-100 rounded-full text-slate-500">
                <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" /></svg>
              </button>

              <div className="mb-6">
                <h2 className="text-xl font-bold uppercase mb-1">{room.name}</h2>
                <p className="text-sm text-slate-500 font-mono tracking-widest">Join Code: {room.join_code}</p>
              </div>

              <div className="flex bg-slate-100 p-1 rounded-xl mb-6">
                <button 
                  onClick={() => { setActiveTab('dashboard'); setShowMobileMenu(false); }} 
                  className={`flex-1 py-3 rounded-lg font-bold text-sm transition-all ${activeTab === 'dashboard' ? 'bg-white shadow-sm text-slate-900' : 'text-slate-500'}`}
                >
                  รายชื่อผู้จอง
                </button>
                <button 
                  onClick={() => { setActiveTab('editor'); setShowMobileMenu(false); }} 
                  className={`flex-1 py-3 rounded-lg font-bold text-sm transition-all ${activeTab === 'editor' ? 'bg-white shadow-sm text-slate-900' : 'text-slate-500'}`}
                >
                  จัดแผนผัง
                </button>
              </div>

              {activeTab === 'editor' && (
                <div className="bg-slate-50 p-5 rounded-xl border border-slate-200 mb-6 shadow-sm">
                  <label className="flex items-center gap-2 text-sm font-bold text-slate-900 mb-3">
                    <svg className="w-5 h-5 text-slate-500" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 8v4l3 3m6-3a9 9 0 11-18 0 9 9 0 0118 0z" /></svg>
                    ตั้งเวลาเปิดจอง
                  </label>
                  <div className="flex flex-col gap-2 mb-3">
                    <input
                      type="datetime-local"
                      value={startTime}
                      onChange={(e) => setStartTime(e.target.value)}
                      className="w-full p-3 rounded-lg border border-slate-300 text-sm outline-none focus:border-indigo-500 bg-white font-bold text-slate-700 shadow-inner"
                    />
                    <input
                      type="datetime-local"
                      value={endTime}
                      onChange={(e) => setEndTime(e.target.value)}
                      className="w-full p-3 rounded-lg border border-slate-300 text-sm outline-none focus:border-indigo-500 bg-white font-bold text-slate-700 shadow-inner"
                    />
                    <button onClick={() => { handleSaveTime(); setShowMobileMenu(false); }} className="w-full bg-slate-900 text-white p-3 rounded-lg font-bold uppercase shadow-md">Save</button>
                  </div>
                  {(startTime || endTime) && (
                    <button onClick={() => { handleClearTime(); setShowMobileMenu(false); }} className="w-full py-2.5 bg-red-50 hover:bg-red-100 text-red-600 font-bold rounded-lg uppercase tracking-wider text-sm border border-red-100 transition-colors">
                      ยกเลิกการตั้งเวลา
                    </button>
                  )}
                </div>
              )}

              {onGoHome && (
                <button 
                  onClick={() => { setShowMobileMenu(false); onGoHome(); }}
                  className="w-full flex items-center justify-center gap-2 py-4 text-red-600 font-bold bg-red-50 rounded-xl uppercase tracking-wider"
                >
                  <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M17 16l4-4m0 0l-4-4m4 4H7m6 4v1a3 3 0 01-3 3H6a3 3 0 01-3-3V7a3 3 0 013-3h4a3 3 0 013 3v1" /></svg> ออกจากระบบ
                </button>
              )}
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}