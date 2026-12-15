'use client'
import React, { useState, useEffect, useRef } from 'react';
import { useDialog } from '@/components/DialogContext';
import { Stage, Layer, Rect, Text, Group, Path } from 'react-konva';

interface ClassroomCanvasProps {
  initialLayout: any[];
  bookings?: any[]; // เพิ่ม Prop รับข้อมูลการจอง
  zones?: any[]; // เพิ่ม Prop รับข้อมูล Zone
  // โหมดแก้ผัง: onSave(ผัง, รายการเปลี่ยนชื่อโต๊ะ) / โหมดผู้จอง: onSave(ชื่อโต๊ะ, รหัสโซน)
  onSave: (a: any, b?: any) => void;
  isReadOnly?: boolean;
  selectedDesk?: string | null; // โต๊ะที่ผู้จองกดเลือกอยู่ (ยังไม่ยืนยัน)
  myDesk?: string | null; // โต๊ะที่ผู้จองจองไว้แล้ว
}

export default function ClassroomCanvas({ 
  initialLayout, 
  bookings = [], // กำหนดค่าเริ่มต้นเป็นอาเรย์ว่าง
  zones = [],
  onSave, 
  isReadOnly = false,
  selectedDesk = null,
  myDesk = null
}: ClassroomCanvasProps) {
  const [desks, setDesks] = useState(initialLayout || []);
  const containerRef = useRef<HTMLDivElement>(null);
  const [dimensions, setDimensions] = useState({ width: 800, height: 500 });
  
  // ระบบ Zoom & Pan
  const [scale, setScale] = useState(1);
  const [stagePos, setStagePos] = useState({ x: 0, y: 0 });
  const lastDist = useRef<number>(0);
  const [editingDesk, setEditingDesk] = useState<any>(null); // State สำหรับโต๊ะที่ถูกคลิกตั้งค่า
  const { showAlert, showConfirm } = useDialog();
  const [toastMessage, setToastMessage] = useState<string | null>(null);
  
  const [useMagnetGrid, setUseMagnetGrid] = useState(true); // สำหรับเปิด-ปิด Snap to Grid เวลาลาก
  const [showAutoLayoutModal, setShowAutoLayoutModal] = useState(false);
  const [globalDeskPrefix, setGlobalDeskPrefix] = useState('T');
  const [autoLayoutConfig, setAutoLayoutConfig] = useState({
    totalDesks: 30,
    desksPerRow: 5, // จำนวนโต๊ะต่อแถว (แนวนอน หรือ แนวลึก)
    deskType: 'single' as 'single' | 'double' | 'gala' | 'long_table' | 'u_shape' | 'theater',
    layoutDirection: 'horizontal' as 'horizontal' | 'vertical', // แนวนอน หรือ แนวตั้ง/แนวลึก
    spacingX: 40,
    spacingY: 40,
    deskPrefix: 'T',
    // ตั้งค่าโหมดโต๊ะกลม (จัดเลี้ยง / ประชุม / อเนกประสงค์)
    tableCount: 8,
    seatsPerTable: 8,
    tablesPerRow: 4,
    showCenterTable: true,
    showStage: true,
    showEntrance: true,
  });

  useEffect(() => {
    setDesks(initialLayout || []);
    
    // คำนวณขนาดหน้าจอเพื่อปรับ Canvas ให้พอดี
    const updateSize = () => {
      if (containerRef.current) {
        const { offsetWidth, offsetHeight } = containerRef.current;
        setDimensions({ width: offsetWidth, height: offsetHeight });
        
        // ปรับซูมออกอัตโนมัติบนหน้าจอมือถือ
        if (offsetWidth < 600 && scale === 1) {
          const initialScale = 0.45; // ซูมออกให้เห็นห้องกว้างขึ้น
          setScale(initialScale);
          setStagePos({ x: (offsetWidth - (800 * initialScale)) / 2, y: 30 }); // จัดกึ่งกลางแกน X ให้เป๊ะ
        }
      }
    };
    setTimeout(updateSize, 100);
    window.addEventListener('resize', updateSize);
    return () => window.removeEventListener('resize', updateSize);
  }, [initialLayout]);

  // ระบบ Pinch-to-Zoom สำหรับหน้าจอมือถือ (ใช้ 2 นิ้วซูม)
  const getDistance = (p1: any, p2: any) => {
    return Math.sqrt(Math.pow(p2.clientX - p1.clientX, 2) + Math.pow(p2.clientY - p1.clientY, 2));
  };

  const getCenter = (p1: any, p2: any) => {
    return { x: (p1.clientX + p2.clientX) / 2, y: (p1.clientY + p2.clientY) / 2 };
  };

  const handleTouchStart = (e: any) => {
    if (e.evt.touches.length === 2) {
      const touch1 = e.evt.touches[0];
      const touch2 = e.evt.touches[1];
      lastDist.current = getDistance(touch1, touch2);
    }
  };

  const handleTouchMove = (e: any) => {
    e.evt.preventDefault();
    if (e.evt.touches.length === 2) {
      const touch1 = e.evt.touches[0];
      const touch2 = e.evt.touches[1];

      const stage = e.target.getStage();
      if (stage.isDragging()) stage.stopDrag(); // หยุดลากกระดานเวลาจะซูม

      const dist = getDistance(touch1, touch2);
      if (!lastDist.current) lastDist.current = dist;

      const oldScale = stage.scaleX();
      const scaleBy = dist / lastDist.current;
      const newScale = Math.max(0.2, Math.min(oldScale * scaleBy, 5)); // ล็อกที่ 20% - 500%

      const center = getCenter(touch1, touch2);
      const container = containerRef.current?.getBoundingClientRect();
      if (!container) return;

      const pointerPosition = { x: center.x - container.left, y: center.y - container.top };
      const mousePointTo = {
        x: (pointerPosition.x - stage.x()) / oldScale,
        y: (pointerPosition.y - stage.y()) / oldScale,
      };

      setScale(newScale);
      setStagePos({
        x: pointerPosition.x - mousePointTo.x * newScale,
        y: pointerPosition.y - mousePointTo.y * newScale,
      });

      lastDist.current = dist;
    }
  };

  const handleTouchEnd = () => { lastDist.current = 0; };

  // ขนาดโต๊ะมาตรฐาน
  const deskWidth = 80;
  const deskHeight = 60; // ปรับจาก 55 เป็น 60 เพื่อให้หาร 20 ลงตัว (พอดี 3 ช่อง Grid)

  // อัปเดตตำแหน่งเมื่อลากโต๊ะเสร็จ
  const handleDragEnd = (id: string, e: any) => {
    if (isReadOnly) return;
    if (e.target === e.target.getStage()) return; // ป้องกันไม่ให้อัปเดตโต๊ะ ถ้าผู้ใช้กำลังลากพื้นกระดาน (Stage)

        const newX = useMagnetGrid ? Math.round(e.target.x() / 20) * 20 : e.target.x();
        const newY = useMagnetGrid ? Math.round(e.target.y() / 20) * 20 : e.target.y();

        // เช็กการซ้อนทับ (Collision Detection)
        const margin = 10; // ระยะยืดหยุ่นยอมให้ขอบซ้อนทับกันได้ 10px
        const isColliding = desks.some((d: any) => {
          if (d.id === id) return false; // ไม่เช็กตัวเอง
          
          const dW = d.width || deskWidth;
          const dH = d.height || deskHeight;
          const currentW = desks.find((od: any) => od.id === id)?.width || deskWidth;
          const currentH = desks.find((od: any) => od.id === id)?.height || deskHeight;

          // ค้นหาว่าขอบของโต๊ะทับกันหรือไม่ (หักลบ margin ออก)
          return (
            newX + margin < d.x + dW - margin &&
            newX + currentW - margin > d.x + margin &&
            newY + margin < d.y + dH - margin &&
            newY + currentH - margin > d.y + margin
          );
        });

        if (isColliding) {
          // ถ้าซ้อนทับ ให้เด้งกลับไปจุดเดิม
          const originalDesk = desks.find((d: any) => d.id === id);
          if (originalDesk) {
            e.target.position({ x: originalDesk.x, y: originalDesk.y });
            e.target.getLayer()?.batchDraw(); // สั่งให้วาดเฟรมใหม่เพื่อรีเฟรช UI ทันที
          }
          setToastMessage('ไม่สามารถวางโต๊ะซ้อนทับกันได้ครับ');
          setTimeout(() => setToastMessage(null), 3000); // แจ้งเตือน 3 วินาทีแล้วซ่อนเอง
          return;
        }

    const newDesks = desks.map((d: any) => {
      if (d.id === id) {
        return { ...d, x: newX, y: newY };
      }
      return d;
    });
    setDesks(newDesks);
    onSave(newDesks); // บันทึกลงฐานข้อมูลอัตโนมัติเมื่อลากเสร็จ
  };

  // ฟังก์ชันเพิ่มโต๊ะใหม่ลงใน Canvas
  const handleAddDesk = () => {
        let newX = 60;
        let newY = 60;
        let isOccupied = true;
        const margin = 10;
        
        // หาตำแหน่งที่ว่างเพื่อไม่ให้โต๊ะเกิดมาทับกัน
        while (isOccupied) {
          isOccupied = desks.some((d: any) => {
            const dW = d.width || deskWidth;
            const dH = d.height || deskHeight;
            return (
              newX + margin < d.x + dW - margin && newX + deskWidth - margin > d.x + margin &&
              newY + margin < d.y + dH - margin && newY + deskHeight - margin > d.y + margin
            )
          });
          if (isOccupied) {
            newX += 20;
            newY += 20;
          }
        }

    const newDesk = {
      id: `T${Date.now()}`,
          x: newX, 
          y: newY,
      label: `${globalDeskPrefix}${desks.length + 1}` // รันเลขโต๊ะอัตโนมัติตาม prefix
    };
    const updatedDesks = [...desks, newDesk];
    setDesks(updatedDesks);
    onSave(updatedDesks); // บันทึกลงฐานข้อมูลอัตโนมัติเมื่อเพิ่มโต๊ะใหม่
  };

  // ฟังก์ชันจัดโต๊ะอัตโนมัติ (Auto-Layout)
  const handleAutoLayout = async () => {
    const { totalDesks, desksPerRow, deskType, layoutDirection, spacingX, spacingY, deskPrefix } = autoLayoutConfig;
    const newDesks: any[] = [];
    const safeItemsPerRow = Math.max(1, desksPerRow); // ป้องกันหาร 0

    let startX = 60;
    const startY = 60; // เปลี่ยนจาก 50 เป็น 60 ให้ลงล็อก Grid

    // คำนวณความกว้างรวมเพื่อหาจุดเริ่มต้นกึ่งกลาง
    let totalWidth = 0;
    if (deskType === 'single') {
      const itemsInRow = layoutDirection === 'horizontal' ? safeItemsPerRow : Math.ceil(totalDesks / safeItemsPerRow);
      const cols = Math.min(totalDesks, itemsInRow);
      totalWidth = cols * deskWidth + Math.max(0, cols - 1) * spacingX;
    } else {
      const totalPairs = Math.ceil(totalDesks / 2);
      const itemsInRow = layoutDirection === 'horizontal' ? safeItemsPerRow : Math.ceil(totalPairs / safeItemsPerRow);
      const cols = Math.min(totalPairs, itemsInRow);
      totalWidth = cols * (2 * deskWidth) + Math.max(0, cols - 1) * spacingX;
    }
    startX = Math.max(60, (dimensions.width - totalWidth) / 2);
    startX = Math.round(startX / 20) * 20; // บังคับให้จุดเริ่มแกน X ลงล็อก Magnet Grid 100%

    for (let i = 0; i < totalDesks; i++) {
      let row, col, x = 0, y = 0;

      if (deskType === 'single') {
        if (layoutDirection === 'horizontal') {
          col = i % safeItemsPerRow; // จัดเรียงแนวนอนทีละแถว
          row = Math.floor(i / safeItemsPerRow);
        } else {
          row = i % safeItemsPerRow; // จัดเรียงแนวลึก/แนวตั้งทีละคอลัมน์
          col = Math.floor(i / safeItemsPerRow);
        }
        
        x = startX + col * (deskWidth + spacingX);
        y = startY + row * (deskHeight + spacingY);

      } else if (deskType === 'double') {
        const pairIndex = Math.floor(i / 2);
        const isSecondInPair = i % 2 !== 0;
        
        if (layoutDirection === 'horizontal') {
          col = pairIndex % safeItemsPerRow;
          row = Math.floor(pairIndex / safeItemsPerRow);
        } else {
          row = pairIndex % safeItemsPerRow;
          col = Math.floor(pairIndex / safeItemsPerRow);
        }

        x = startX + col * (2 * deskWidth + spacingX);
        if (isSecondInPair) x += deskWidth; // โต๊ะคู่ตัวที่สองติดกับตัวแรก

        y = startY + row * (deskHeight + spacingY);
      }

      // โหมด Single และ Double (รูปแบบพิเศษอื่น ๆ อยู่ในบล็อกด้านล่าง)
      if (deskType === 'single' || deskType === 'double') {
        // Snap ลง Grid อัตโนมัติเวลาสร้าง
        if (useMagnetGrid) {
          x = Math.round(x / 20) * 20;
          y = Math.round(y / 20) * 20;
        }

        newDesks.push({
          id: `T${Date.now()}_${i}`,
          x, y,
          label: `${deskPrefix}${i + 1}`,
          isLocked: false,
          isObject: false
        });
      }
    }

    // ชื่อโต๊ะ/แถว A..Z, AA, AB, ...
    const tableName = (n: number) => {
      let name = '';
      let k = n;
      do { name = String.fromCharCode(65 + (k % 26)) + name; k = Math.floor(k / 26) - 1; } while (k >= 0);
      return name;
    };
    const snap20 = (v: number) => Math.round(v / 20) * 20;
    const addStage = (centerX: number) => {
      if (!autoLayoutConfig.showStage) return;
      newDesks.push({
        id: `STAGE_${Date.now()}`,
        x: snap20(centerX - 150), y: 40, width: 300, height: 60,
        label: 'เวที (STAGE)', isLocked: true, isObject: true,
      });
    };
    const addEntrance = (centerX: number) => {
      if (!autoLayoutConfig.showEntrance) return;
      const bottom = newDesks.reduce((m: number, d: any) => Math.max(m, d.y + (d.height || deskHeight)), 0);
      newDesks.push({
        id: `ENTRANCE_${Date.now()}`,
        x: snap20(centerX - 100), y: snap20(bottom + 40), width: 200, height: 60,
        label: 'ทางเข้า (ENTRANCE)', isLocked: true, isObject: true,
      });
    };
    // แนวลึกของตัวยู/โรงละคร: หมุนผังให้เวทีอยู่ด้านซ้าย ที่นั่งหันเข้าทางซ้าย
    // สลับแกนโดยปรับสัดส่วนตามขนาดโต๊ะ (80x60) เพื่อไม่ให้ที่นั่งทับกัน
    const rotateToDepth = () => {
      const seats = newDesks.filter((d: any) => !d.isObject);
      const moved = seats.map((d: any) => ({
        ...d,
        x: (d.y + deskHeight / 2) * (deskWidth / deskHeight) - deskWidth / 2,
        y: (d.x + deskWidth / 2) * (deskHeight / deskWidth) - deskHeight / 2,
      }));
      const minX = Math.min(...moved.map((d: any) => d.x));
      const minY = Math.min(...moved.map((d: any) => d.y));
      const startLeft = autoLayoutConfig.showStage ? 160 : 60;
      newDesks.length = 0;
      moved.forEach((d: any) => newDesks.push({ ...d, x: snap20(d.x - minX + startLeft), y: snap20(d.y - minY + 60) }));
      const right = Math.max(...newDesks.map((d: any) => d.x + deskWidth));
      const bottom = Math.max(...newDesks.map((d: any) => d.y + deskHeight));
      const middle = (60 + bottom) / 2;
      if (autoLayoutConfig.showStage) {
        newDesks.push({ id: `STAGE_${Date.now()}`, x: 40, y: snap20(middle - 150), width: 80, height: 300, label: 'เวที', isLocked: true, isObject: true });
      }
      if (autoLayoutConfig.showEntrance) {
        newDesks.push({ id: `ENTRANCE_${Date.now()}`, x: snap20(right + 40), y: snap20(middle - 100), width: 80, height: 200, label: 'ทางเข้า', isLocked: true, isObject: true });
      }
    };
    const clampInt = (v: number, min: number, max: number) => Math.min(max, Math.max(min, Math.floor(v) || min));
    const topY = autoLayoutConfig.showStage ? 160 : 60;

    if (deskType === 'long_table') {
      const tables = clampInt(autoLayoutConfig.tableCount, 1, 30);
      const perSide = clampInt(autoLayoutConfig.seatsPerTable, 1, 30);
      const deep = layoutDirection === 'vertical'; // แนวลึก: โต๊ะยาวจากหน้าห้องไปหลังห้อง วางเรียงข้างกัน
      const tableThick = 40;
      const length = perSide * (deep ? deskHeight : deskWidth);
      const thickness = (deep ? deskWidth : deskHeight) * 2 + tableThick;
      const pitch = thickness + (deep ? spacingX : spacingY);
      const totalW = deep ? tables * pitch - spacingX : length;
      const left = Math.max(60, snap20((dimensions.width - totalW) / 2));
      addStage(left + totalW / 2);
      for (let t = 0; t < tables; t++) {
        const name = tableName(t);
        const origin = (deep ? left : topY) + t * pitch;
        const seat = (no: number, along: number, across: number) => {
          newDesks.push({
            id: `T_${name}${no}_${Date.now()}`,
            x: deep ? origin + across : left + along,
            y: deep ? topY + along : origin + across,
            label: `${name}${no}`, isLocked: false, isObject: false,
          });
        };
        const seatDepth = deep ? deskWidth : deskHeight;
        for (let j = 0; j < perSide; j++) {
          const along = j * (deep ? deskHeight : deskWidth);
          seat(j + 1, along, 0);
          seat(perSide + j + 1, along, seatDepth + tableThick);
        }
        if (autoLayoutConfig.showCenterTable) {
          newDesks.push({
            id: `CENTER_${name}_${Date.now()}`,
            x: deep ? origin + seatDepth : left,
            y: deep ? topY : origin + seatDepth,
            width: deep ? tableThick : length,
            height: deep ? length : tableThick,
            label: `โต๊ะยาว ${name}`, isLocked: true, isObject: true,
          });
        }
      }
      addEntrance(left + totalW / 2);
    }

    if (deskType === 'u_shape') {
      const n = clampInt(autoLayoutConfig.seatsPerTable, 2, 20); // ที่นั่งต่อแขน
      const cols = n + 2;
      const totalW = cols * deskWidth;
      const left = Math.max(60, snap20((dimensions.width - totalW) / 2));
      addStage(left + totalW / 2);
      let c = 1;
      const seat = (x: number, y: number) => {
        newDesks.push({ id: `T_U${c}_${Date.now()}`, x, y, label: `${deskPrefix || 'U'}${c}`, isLocked: false, isObject: false });
        c++;
      };
      for (let r = 0; r < n; r++) seat(left, topY + r * deskHeight);                       // แขนซ้าย
      for (let col = 0; col < cols; col++) seat(left + col * deskWidth, topY + n * deskHeight); // ฐาน
      for (let r = n - 1; r >= 0; r--) seat(left + (cols - 1) * deskWidth, topY + r * deskHeight); // แขนขวา
      if (layoutDirection === 'vertical') rotateToDepth();
      else addEntrance(left + totalW / 2);
    }

    if (deskType === 'theater') {
      const rows = clampInt(autoLayoutConfig.tableCount, 1, 30);
      const firstSeats = clampInt(autoLayoutConfig.seatsPerTable, 2, 40);
      const halfSpan = Math.PI / 3; // โค้งกว้างรวม 120 องศา
      const gap = deskWidth + 10;
      // คำนวณรัศมีของแต่ละแถว ให้ที่นั่งไม่ชิดกันเกินไป และแต่ละแถวห่างกันพอ
      const radii: number[] = [];
      const counts: number[] = [];
      for (let r = 0; r < rows; r++) {
        const count = firstSeats + r * 2;
        const need = Math.ceil((count - 1) * gap / (2 * halfSpan));
        const prev = r === 0 ? 100 : radii[r - 1] + deskHeight + 20;
        radii.push(Math.max(need, prev, 120));
        counts.push(count);
      }
      const maxR = radii[rows - 1];
      const halfW = maxR * Math.sin(halfSpan) + deskWidth / 2;
      const cx = Math.max(60 + halfW, snap20(dimensions.width / 2));
      const cy = autoLayoutConfig.showStage ? 120 : 40;
      addStage(cx);
      for (let r = 0; r < rows; r++) {
        const name = tableName(r);
        for (let j = 0; j < counts[r]; j++) {
          const t = counts[r] === 1 ? 0 : -halfSpan + (j * 2 * halfSpan) / (counts[r] - 1);
          let x = cx + radii[r] * Math.sin(t) - deskWidth / 2;
          let y = cy + radii[r] * Math.cos(t) - deskHeight / 2;
          if (useMagnetGrid) { x = snap20(x); y = snap20(y); }
          newDesks.push({ id: `T_${name}${j + 1}_${Date.now()}`, x, y, label: `${name}${j + 1}`, isLocked: false, isObject: false });
        }
      }
      if (layoutDirection === 'vertical') rotateToDepth();
      else addEntrance(cx);
    }

    if (deskType === 'gala') {
      const tableCount = Math.min(60, Math.max(1, Math.floor(autoLayoutConfig.tableCount) || 1));
      const seats = Math.min(24, Math.max(2, Math.floor(autoLayoutConfig.seatsPerTable) || 2));
      const perRow = Math.min(12, Math.max(1, Math.floor(autoLayoutConfig.tablesPerRow) || 1));
      const stamp = Date.now();

      // รัศมีวงที่นั่งปรับตามจำนวนที่นั่ง เพื่อไม่ให้ที่นั่งทับกัน
      const groupRadius = Math.max(80, Math.ceil((seats * deskWidth) / (2 * Math.PI) / 20) * 20);
      const pitchX = 2 * groupRadius + deskWidth + spacingX;
      const pitchY = 2 * groupRadius + deskHeight + spacingY;

      const deep = layoutDirection === 'vertical'; // แนวลึก: เรียงลงมาให้ครบแถวตั้งก่อนแล้วค่อยขึ้นแถวถัดไป
      const cols = deep ? Math.ceil(tableCount / perRow) : Math.min(tableCount, perRow);
      const totalWidthGala = cols * pitchX - spacingX;
      const left = Math.max(60, Math.round((dimensions.width - totalWidthGala) / 2 / 20) * 20);
      const firstCenterX = left + groupRadius + deskWidth / 2;
      const firstCenterY = (autoLayoutConfig.showStage ? 160 : 60) + groupRadius + deskHeight / 2;

      if (autoLayoutConfig.showStage) {
        newDesks.push({
          id: `STAGE_${stamp}`,
          x: Math.round((left + totalWidthGala / 2 - 150) / 20) * 20,
          y: 40,
          width: 300,
          height: 60,
          label: 'เวที (STAGE)',
          isLocked: true,
          isObject: true,
        });
      }

      for (let g = 0; g < tableCount; g++) {
        const col = deep ? Math.floor(g / perRow) : g % perRow;
        const row = deep ? g % perRow : Math.floor(g / perRow);
        const centerX = firstCenterX + col * pitchX;
        const centerY = firstCenterY + row * pitchY;
        const name = tableName(g);

        if (autoLayoutConfig.showCenterTable) {
          const size = Math.max(40, Math.floor(((groupRadius - Math.max(deskWidth, deskHeight) / 2 - 10) * 2) / 20) * 20);
          newDesks.push({
            id: `CENTER_${name}_${stamp}`,
            x: Math.round((centerX - size / 2) / 20) * 20,
            y: Math.round((centerY - size / 2) / 20) * 20,
            width: size,
            height: size,
            label: `โต๊ะ ${name}`,
            isLocked: true,
            isObject: true,
          });
        }

        for (let j = 0; j < seats; j++) {
          const angle = (j * 2 * Math.PI) / seats;
          let deskX = centerX + groupRadius * Math.sin(angle) - deskWidth / 2;
          let deskY = centerY - groupRadius * Math.cos(angle) - deskHeight / 2;

          if (useMagnetGrid) {
            deskX = Math.round(deskX / 20) * 20;
            deskY = Math.round(deskY / 20) * 20;
          }

          newDesks.push({
            id: `T_${name}${j + 1}_${stamp}`,
            x: deskX,
            y: deskY,
            label: `${name}${j + 1}`,
            isLocked: false,
            isObject: false
          });
        }
      }

      if (autoLayoutConfig.showEntrance) {
        const lastRow = deep ? Math.min(tableCount, perRow) - 1 : Math.floor((tableCount - 1) / perRow);
        newDesks.push({
          id: `ENTRANCE_${stamp}`,
          x: Math.round((left + totalWidthGala / 2 - 100) / 20) * 20,
          y: Math.round((firstCenterY + lastRow * pitchY + groupRadius + deskHeight / 2 + 40) / 20) * 20,
          width: 200,
          height: 60,
          label: 'ทางเข้า (ENTRANCE)',
          isLocked: true,
          isObject: true,
        });
      }
    }

    const isConfirmed = await showConfirm('การจัดโต๊ะอัตโนมัติจะล้างแผนผังเดิมทั้งหมด คุณแน่ใจหรือไม่?');
    if (isConfirmed) {
      setDesks(newDesks);
      setShowAutoLayoutModal(false);
      onSave(newDesks); // บันทึกลงฐานข้อมูลอัตโนมัติ
    }
  };

  return (
    <div 
      ref={containerRef}
      className="w-full h-full min-h-[50vh] md:min-h-[600px] flex-1 bg-slate-50 bg-[radial-gradient(#cbd5e1_1px,transparent_1px)] [background-size:20px_20px] rounded-none md:rounded-xl border-y md:border border-slate-200 overflow-hidden relative group"
      style={{ touchAction: 'none' }} // ป้องกันจอไหลตอนใช้นิ้วลากแผนผัง
    >
      {/* Toast แจ้งเตือนขนาดเล็ก */}
      {toastMessage && (
        <div className="absolute top-20 md:top-4 left-1/2 -translate-x-1/2 z-[60] bg-red-600 text-white px-4 py-2 rounded-lg shadow-lg font-bold text-sm animate-in fade-in slide-in-from-top-4 pointer-events-none">
          {toastMessage}
        </div>
      )}
      
      {/* แสดงปุ่มบันทึกแผนผังเฉพาะในโหมด Admin/Editor */}
      {!isReadOnly && (
        <div className="absolute top-4 left-4 z-20 flex flex-wrap gap-2 bg-white/90 backdrop-blur p-2 rounded-lg shadow-sm border border-slate-200">
          {/* Toggle ปิด/เปิด Magnet Grid */}
          <label className="flex items-center gap-2 bg-slate-50 px-3 py-2 rounded-md border border-slate-200 cursor-pointer hover:bg-slate-100 transition-colors hidden md:flex">
            <input 
              type="checkbox" 
              checked={useMagnetGrid} 
              onChange={(e) => setUseMagnetGrid(e.target.checked)}
              className="w-4 h-4 text-slate-900 rounded focus:ring-slate-900 cursor-pointer"
            />
            <span className="text-xs font-bold text-slate-700 uppercase tracking-wider">Magnet Grid</span>
          </label>
          
          <button
            onClick={() => setShowAutoLayoutModal(true)}
            className="bg-indigo-50 hover:bg-indigo-100 text-indigo-700 px-4 py-2 rounded-md font-bold transition-colors text-sm flex items-center uppercase"
          >
            <span className="flex items-center gap-1.5">
              <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 6a2 2 0 012-2h2a2 2 0 012 2v2a2 2 0 01-2 2H6a2 2 0 01-2-2V6zM14 6a2 2 0 012-2h2a2 2 0 012 2v2a2 2 0 01-2 2h-2a2 2 0 01-2-2V6zM4 16a2 2 0 012-2h2a2 2 0 012 2v2a2 2 0 01-2 2H6a2 2 0 01-2-2v-2zM14 16a2 2 0 012-2h2a2 2 0 012 2v2a2 2 0 01-2 2h-2a2 2 0 01-2-2v-2z" /></svg> Auto Layout
            </span>
          </button>
          
          <div className="flex items-center border border-slate-200 rounded-md overflow-hidden bg-white">
            <input 
              type="text" 
              value={globalDeskPrefix} 
              onChange={(e) => setGlobalDeskPrefix(e.target.value)}
              className="w-12 px-2 py-2 text-center text-sm font-bold text-slate-800 outline-none border-r border-slate-200"
              placeholder="Ex: A"
              title="Prefix ชื่อโต๊ะ"
            />
            <button
              onClick={handleAddDesk}
              className="bg-slate-900 hover:bg-slate-800 text-white px-4 py-2 font-bold transition-colors text-sm flex items-center uppercase h-full"
            >
              <span className="flex items-center gap-1.5">
                <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 4v16m8-8H4" /></svg> Add Desk
              </span>
            </button>
          </div>
        </div>
      )}
      
      {/* เส้นบอกกึ่งกลางห้อง (UI ตามรูป) */}
      <div className="absolute top-0 bottom-0 left-1/2 w-px bg-slate-200 -translate-x-1/2 pointer-events-none hidden md:block" />

      {/* ชุดปุ่ม Zoom */}
      <div className="absolute bottom-6 right-4 flex items-center gap-1 bg-white/90 backdrop-blur p-1 rounded-lg shadow-sm border border-slate-200 z-20">
        <button onClick={() => setScale(s => Math.max(0.2, s / 1.2))} className="w-8 h-8 md:w-10 md:h-10 flex items-center justify-center bg-white hover:bg-slate-100 rounded-md text-slate-700 font-bold text-lg transition-colors">-</button>
        <button onClick={() => { setScale(1); setStagePos({ x: 0, y: 0 }); }} className="w-12 md:w-16 text-center text-xs md:text-sm font-bold text-slate-500 hover:text-slate-900 transition-colors">
          {Math.round(scale * 100)}%
        </button>
        <button onClick={() => setScale(s => Math.min(5, s * 1.2))} className="w-8 h-8 md:w-10 md:h-10 flex items-center justify-center bg-white hover:bg-slate-100 rounded-md text-slate-700 font-bold text-lg transition-colors">+</button>
      </div>
      
      <Stage 
        width={dimensions.width} 
        height={dimensions.height}
        scaleX={scale}
        scaleY={scale}
        x={stagePos.x}
        y={stagePos.y}
        draggable={true} // อนุญาตให้ลากกระดานได้
        dragDistance={10} // นิ้วขยับเล็กน้อยยังนับเป็นการแตะ ไม่ใช่การลากกระดาน
        onTouchStart={handleTouchStart}
        onTouchMove={handleTouchMove}
        onTouchEnd={handleTouchEnd}
        onTouchCancel={handleTouchEnd}
        onDragEnd={(e) => {
          if (e.target === e.target.getStage()) {
            setStagePos({ x: e.target.x(), y: e.target.y() });
          }
        }}
      >
        <Layer>
          {desks.map((desk: any) => {
            // ตรวจสอบว่าโต๊ะนี้ถูกจองหรือยัง
            const booking = bookings.find(b => b.desk_id === desk.label);
            // โต๊ะที่แอดมินล็อกไว้ว่าจองแล้ว จะแสดงเหมือนมีผู้จอง
            const isReserved = !!desk.isReserved && !desk.isObject;
            const isBooked = !!booking || isReserved;
            const ownerName = booking?.user_name || (isReserved ? desk.reservedFor || 'จองแล้ว' : '');

            // กำหนดสีตามสถานะ (โต๊ะปกติ vs สิ่งของ)
            let fillColor = isBooked ? '#F1F5F9' : '#DEFF9A'; 
            let strokeColor = isBooked ? '#CBD5E1' : '#4ade80';
            if (desk.isObject) {
              fillColor = '#E2E8F0';
              strokeColor = '#94A3B8';
            }
            const isMine = !desk.isObject && !!myDesk && desk.label === myDesk;
            const isSelected = !desk.isObject && !isBooked && !!selectedDesk && desk.label === selectedDesk;
            if (isMine) {
              fillColor = '#A7F3D0';
              strokeColor = '#059669';
            } else if (isSelected) {
              fillColor = '#FDE047';
              strokeColor = '#CA8A04';
            }

            const currentW = desk.width || deskWidth;
            const currentH = desk.height || deskHeight;
            const zoneName = desk.zoneId && zones.length > 0 ? zones.find(z => z.id === desk.zoneId)?.zone_name : null;

            return (
              <Group
                key={desk.id}
                x={desk.x}
                y={desk.y}
                draggable={!isReadOnly && !desk.isLocked} // ลากไม่ได้ถ้าถูกล็อก หรือเป็นโหมด ReadOnly
                dragBoundFunc={function(this: any, pos) {
                  let logicalX = (pos.x - stagePos.x) / scale;
                  let logicalY = (pos.y - stagePos.y) / scale;
                  
                  if (useMagnetGrid) {
                    logicalX = Math.round(logicalX / 20) * 20;
                    logicalY = Math.round(logicalY / 20) * 20;
                  }

                  return {
                    x: logicalX * scale + stagePos.x,
                    y: logicalY * scale + stagePos.y,
                  };
                }}
                onDragEnd={(e) => handleDragEnd(desk.id, e)}
                onClick={() => {
                  if (isReadOnly) {
                    if (desk.isObject) return showAlert('นี่คือสิ่งของ ไม่สามารถจองได้ครับ');
                    if (!isBooked) {
                      onSave(desk.label, desk.zoneId); // ถ้าว่างถึงจะกดจองได้ พร้อมส่ง zoneId
                    } else {
                      showAlert(`โต๊ะหมายเลข ${desk.label} ถูกจองโดยคุณ ${ownerName} แล้วครับ`);
                    }
                  } else {
                    setEditingDesk({ ...desk }); // เปิด Modal ตั้งค่าโต๊ะ
                  }
                }}
                onTap={() => { // เพิ่ม onTap สำหรับรองรับบนมือถือ
                  if (isReadOnly) {
                    if (desk.isObject) return showAlert('นี่คือสิ่งของ ไม่สามารถจองได้ครับ');
                    if (!isBooked) {
                      onSave(desk.label, desk.zoneId);
                    } else {
                      showAlert(`โต๊ะหมายเลข ${desk.label} ถูกจองโดยคุณ ${ownerName} แล้วครับ`);
                    }
                  } else {
                    setEditingDesk({ ...desk });
                  }
                }}
                // เปลี่ยน Mouse cursor เมื่อชี้
                onMouseEnter={(e: any) => {
                  const container = e.target.getStage().container();
                  if (!isReadOnly) {
                    container.style.cursor = desk.isLocked ? 'pointer' : 'move';
                  } else {
                    container.style.cursor = desk.isObject ? 'default' : (isBooked ? 'not-allowed' : 'pointer');
                  }
                }}
                onMouseLeave={(e: any) => {
                  const container = e.target.getStage().container();
                  container.style.cursor = 'default';
                }}
              >
                {/* ตัวโต๊ะ */}
                <Rect
                  width={currentW}
                  height={currentH}
                  fill={fillColor}
                  stroke={strokeColor}
                  strokeWidth={isSelected || isMine ? 4 : 2}
                  cornerRadius={10}
                  // ปิด Perfect Draw ช่วยลดอาการกระตุกตอนซูม/แพนมหาศาล
                  perfectDrawEnabled={false} 
                />
                
                {/* แสดงไอคอนล็อกเฉพาะโหมด Editor */}
                {!isReadOnly && desk.isLocked && (
                  <Path 
                    data="M12 15v2m-6 4h12a2 2 0 002-2v-6a2 2 0 00-2-2H6a2 2 0 00-2 2v6a2 2 0 002 2zm10-10V7a4 4 0 00-8 0v4h8z" 
                    stroke="#64748B" 
                    strokeWidth={2} 
                    fill="none"
                    scale={{x: 0.5, y: 0.5}} 
                    x={5} 
                    y={5} 
                    listening={false} // ปิดการรับ Event คลิก
                    perfectDrawEnabled={false}
                  />
                )}

                {/* หมายเลขโต๊ะ (ซ่อนมุมบนขวาถ้าเป็นสิ่งของ) */}
                {!desk.isObject && (
                  <Text
                    text={desk.label}
                    x={currentW - 25} // ชิดมุมขวาบน
                    y={5}
                    fontSize={10}
                    fontStyle="bold"
                    fill={isBooked ? "#94A3B8" : "#166534"}
                    listening={false} // ปิด Event ทำให้เมาส์ไม่หน่วง
                    perfectDrawEnabled={false}
                  />
                )}

                {/* ชื่อผู้จอง หรือชื่อสิ่งของ (แสดงตรงกลางโต๊ะ) */}
                <Text
                  text={desk.isObject ? desk.label : isMine ? 'ที่นั่งของคุณ' : isSelected ? 'เลือกอันนี้' : (isBooked ? ownerName : 'ว่าง')} 
                  width={currentW - 10} // เว้นขอบ
                  height={currentH - 15}
                  x={5}
                  y={currentH / 2 - 6} // ให้อยู่ตรงกลางมากขึ้น
                  align="center"
                  verticalAlign="middle"
                  fontSize={12}
                  fontStyle={(isBooked || desk.isObject) && !isMine ? "normal" : "bold"}
                  fill={isMine ? "#047857" : isSelected ? "#713F12" : desk.isObject ? "#475569" : (isBooked ? "#475569" : "#15803D")}
                  // ตัดคำถ้าชื่อยาวเกิน
                  ellipsis={true}
                  wrap="none"
                  listening={false}
                  perfectDrawEnabled={false}
                />

                {/* แสดงป้ายโซนถ้ามี */}
                {zoneName && (
                  <Text
                    text={`[${zoneName}]`}
                    x={5}
                    y={currentH - 15}
                    fontSize={9}
                    fontStyle="bold"
                    fill="#F59E0B"
                    listening={false}
                    perfectDrawEnabled={false}
                  />
                )}
              </Group>
            );
          })}
        </Layer>
      </Stage>

      {/* Modal ตั้งค่าโต๊ะ (โหมด Editor) */}
      {!isReadOnly && editingDesk && (
        <div 
          className="absolute inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4"
          onPointerDown={(e) => e.stopPropagation()}
          onWheel={(e) => e.stopPropagation()}
        >
          <div className="bg-white p-6 rounded-xl shadow-xl w-full max-w-sm border border-slate-200">
            <h3 className="text-lg font-bold mb-4 text-slate-900 uppercase border-b border-slate-100 pb-2 flex items-center gap-2">
              <svg className="w-5 h-5 text-slate-500" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M10.325 4.317c.426-1.756 2.924-1.756 3.35 0a1.724 1.724 0 002.573 1.066c1.543-.94 3.31.826 2.37 2.37a1.724 1.724 0 001.065 2.572c1.756.426 1.756 2.924 0 3.35a1.724 1.724 0 00-1.066 2.573c.94 1.543-.826 3.31-2.37 2.37a1.724 1.724 0 00-2.572 1.065c-.426 1.756-2.924 1.756-3.35 0a1.724 1.724 0 00-2.573-1.066c-1.543.94-3.31-.826-2.37-2.37a1.724 1.724 0 00-1.065-2.572c-1.756-.426-1.756-2.924 0-3.35a1.724 1.724 0 001.066-2.573c-.94-1.543.826-3.31 2.37-2.37.996.608 2.296.07 2.572-1.065z" /><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 12a3 3 0 11-6 0 3 3 0 016 0z" /></svg> ตั้งค่าวัตถุ
            </h3>
            
            <div className="space-y-4">
              <div>
                <label className="text-xs font-bold text-slate-400 uppercase tracking-widest mb-1 block">ชื่อโต๊ะ / สิ่งของ</label>
                <input
                  type="text"
                  value={editingDesk.label}
                  onChange={(e) => setEditingDesk({...editingDesk, label: e.target.value})}
                  className="w-full p-2.5 border border-slate-300 rounded-lg outline-none focus:border-slate-900 font-bold text-slate-800 transition-colors"
                />
              </div>

              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="text-xs font-bold text-slate-400 uppercase tracking-widest mb-1 block">ความกว้าง</label>
                  <input
                    type="number"
                    value={editingDesk.width || deskWidth}
                    onChange={(e) => setEditingDesk({...editingDesk, width: parseInt(e.target.value) || deskWidth})}
                    className="w-full p-2.5 border border-slate-300 rounded-lg outline-none focus:border-slate-900 font-bold text-slate-800 transition-colors"
                  />
                </div>
                <div>
                  <label className="text-xs font-bold text-slate-400 uppercase tracking-widest mb-1 block">ความสูง</label>
                  <input
                    type="number"
                    value={editingDesk.height || deskHeight}
                    onChange={(e) => setEditingDesk({...editingDesk, height: parseInt(e.target.value) || deskHeight})}
                    className="w-full p-2.5 border border-slate-300 rounded-lg outline-none focus:border-slate-900 font-bold text-slate-800 transition-colors"
                  />
                </div>
              </div>

              {zones.length > 0 && (
                <div>
                  <label className="text-xs font-bold text-slate-400 uppercase tracking-widest mb-1 block">กำหนดโซน (Zone)</label>
                  <select
                    value={editingDesk.zoneId || ''}
                    onChange={(e) => setEditingDesk({...editingDesk, zoneId: e.target.value})}
                    className="w-full p-2.5 border border-slate-300 rounded-lg outline-none focus:border-slate-900 font-bold text-slate-800 transition-colors bg-white"
                  >
                    <option value="">-- ไม่ระบุโซน --</option>
                    {zones.map(z => (
                      <option key={z.id} value={z.id}>{z.zone_name}</option>
                    ))}
                  </select>
                </div>
              )}
              
              <label className="flex items-center gap-3 p-3 border border-slate-200 rounded-lg cursor-pointer hover:bg-slate-50 transition-colors">
                <input
                  type="checkbox"
                  checked={editingDesk.isLocked || false}
                  onChange={(e) => setEditingDesk({...editingDesk, isLocked: e.target.checked})}
                  className="w-5 h-5 text-red-600 rounded focus:ring-red-500 cursor-pointer"
                />
                <div className="flex-1">
                  <div className="text-sm font-bold text-slate-800 flex items-center gap-1.5">
                    <svg className="w-4 h-4 text-slate-500" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 15v2m-6 4h12a2 2 0 002-2v-6a2 2 0 00-2-2H6a2 2 0 00-2 2v6a2 2 0 002 2zm10-10V7a4 4 0 00-8 0v4h8z" /></svg> ล็อกตำแหน่ง
                  </div>
                  <div className="text-xs text-slate-400">ป้องกันการเผลอลากขยับ</div>
                </div>
              </label>

              {!editingDesk.isObject && (
                <div className="p-3 border border-slate-200 rounded-lg">
                  <label className="flex items-center gap-3 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={editingDesk.isReserved || false}
                      onChange={(e) => setEditingDesk({...editingDesk, isReserved: e.target.checked})}
                      className="w-5 h-5 cursor-pointer"
                    />
                    <div className="flex-1">
                      <div className="text-sm font-bold text-slate-800">ล็อกว่าจองแล้ว</div>
                      <div className="text-xs text-slate-400">ผู้ใช้จะเห็นว่าจองแล้ว และจองไม่ได้</div>
                    </div>
                  </label>
                  {editingDesk.isReserved && (
                    <input
                      type="text"
                      value={editingDesk.reservedFor || ''}
                      onChange={(e) => setEditingDesk({...editingDesk, reservedFor: e.target.value})}
                      placeholder="ชื่อที่แสดงบนโต๊ะ (ไม่บังคับ)"
                      className="mt-2 w-full p-2 border border-slate-300 rounded-lg outline-none focus:border-slate-900 text-sm font-bold text-slate-800"
                    />
                  )}
                </div>
              )}

              <label className="flex items-center gap-3 p-3 border border-slate-200 rounded-lg cursor-pointer hover:bg-slate-50 transition-colors">
                <input
                  type="checkbox"
                  checked={editingDesk.isObject || false}
                  onChange={(e) => setEditingDesk({...editingDesk, isObject: e.target.checked})}
                  className="w-5 h-5 text-red-600 rounded focus:ring-red-500 cursor-pointer"
                />
                <div className="flex-1">
                  <div className="text-sm font-bold text-slate-800 flex items-center gap-1.5">
                    <svg className="w-4 h-4 text-slate-500" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 8h14M5 8a2 2 0 110-4h14a2 2 0 110 4M5 8v10a2 2 0 002 2h10a2 2 0 002-2V8m-9 4h4" /></svg> เป็นสิ่งของตกแต่ง
                  </div>
                  <div className="text-xs text-slate-400">ผู้ใช้จะไม่สามารถจองได้</div>
                </div>
              </label>
            </div>

            <div className="mt-6 flex justify-end gap-2">
              <button
                onClick={() => {
                  const newDesks = desks.filter((d: any) => d.id !== editingDesk.id);
                  setDesks(newDesks);
                  setEditingDesk(null);
                  onSave(newDesks); // บันทึกลงฐานข้อมูลทันทีเมื่อกดลบ
                }}
                className="px-4 py-2 bg-red-50 text-red-600 font-bold rounded-lg hover:bg-red-100 transition-colors mr-auto text-sm uppercase"
              >
                Delete
              </button>
              <button
                onClick={() => setEditingDesk(null)}
                className="px-4 py-2 text-slate-500 font-bold hover:bg-slate-100 rounded-lg transition-colors text-sm uppercase"
              >
                Cancel
              </button>
              <button
                onClick={async () => {
                  const original = desks.find((d: any) => d.id === editingDesk.id);
                  const label = String(editingDesk.label || '').trim();
                  const w = editingDesk.width || deskWidth;
                  const h = editingDesk.height || deskHeight;

                  // ปิดช่องโหว่: ตรวจสอบค่าที่แก้ไขก่อนบันทึก
                  if (!label) return showAlert('กรุณาระบุชื่อโต๊ะ / สิ่งของ');
                  if (w < 40 || w > 400 || h < 40 || h > 400) {
                    return showAlert('ขนาดต้องอยู่ระหว่าง 40 - 400');
                  }
                  // ชื่อโต๊ะซ้ำกันไม่ได้ (การจองอ้างอิงด้วยชื่อ จะทำให้จองข้อมูลปนกัน)
                  if (desks.some((d: any) => d.id !== editingDesk.id && String(d.label).trim() === label)) {
                    return showAlert(`ชื่อ "${label}" ซ้ำกับโต๊ะอื่นในผัง`);
                  }
                  // โต๊ะที่มีคนจองแล้ว เปลี่ยนเป็นสิ่งของไม่ได้ (เปลี่ยนชื่อได้ การจองจะย้ายตามชื่อใหม่)
                  const hasBooking = original && bookings.some(b => b.desk_id === original.label);
                  if (hasBooking && editingDesk.isObject) {
                    return showAlert('โต๊ะนี้มีผู้จองแล้ว ไม่สามารถเปลี่ยนเป็นสิ่งของได้ (ลบการจองก่อน)');
                  }
                  const renames = hasBooking && label !== original.label ? [{ from: original.label, to: label }] : undefined;
                  if (hasBooking && editingDesk.isReserved && !original.isReserved) {
                    return showAlert('โต๊ะนี้มีผู้จองอยู่แล้ว ไม่จำเป็นต้องล็อก');
                  }
                  // ห้ามขยายขนาดจนซ้อนทับโต๊ะอื่น
                  const margin = 10;
                  const overlap = desks.some((d: any) => {
                    if (d.id === editingDesk.id) return false;
                    const dW = d.width || deskWidth;
                    const dH = d.height || deskHeight;
                    return (
                      editingDesk.x + margin < d.x + dW - margin &&
                      editingDesk.x + w - margin > d.x + margin &&
                      editingDesk.y + margin < d.y + dH - margin &&
                      editingDesk.y + h - margin > d.y + margin
                    );
                  });
                  if (overlap) return showAlert('ขนาดนี้ทำให้โต๊ะซ้อนทับกัน');

                  const updated = { ...editingDesk, label };
                  const newDesks = desks.map((d: any) => d.id === editingDesk.id ? updated : d);
                  setDesks(newDesks);
                  setEditingDesk(null);
                  onSave(newDesks, renames); // บันทึกลงฐานข้อมูลทันทีเมื่อแก้ไข (พร้อมย้ายการจองตามชื่อใหม่)
                }}
                className="px-5 py-2 bg-red-600 text-white font-bold rounded-lg hover:bg-red-700 transition-colors text-sm uppercase"
              >
                Save
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modal สำหรับจัดโต๊ะอัตโนมัติ */}
      {!isReadOnly && showAutoLayoutModal && (
        <div 
          className="absolute inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4"
          onPointerDown={(e) => e.stopPropagation()}
          onWheel={(e) => e.stopPropagation()}
        >
          <div className="bg-white p-6 rounded-xl shadow-xl w-full max-w-md border border-slate-200 max-h-[90vh] overflow-y-auto">
            <h3 className="text-lg font-bold mb-4 text-slate-900 uppercase border-b border-slate-100 pb-2 flex items-center gap-2">
              <svg className="w-5 h-5 text-slate-500" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 6a2 2 0 012-2h2a2 2 0 012 2v2a2 2 0 01-2 2H6a2 2 0 01-2-2V6zM14 6a2 2 0 012-2h2a2 2 0 012 2v2a2 2 0 01-2 2h-2a2 2 0 01-2-2V6zM4 16a2 2 0 012-2h2a2 2 0 012 2v2a2 2 0 01-2 2H6a2 2 0 01-2-2v-2zM14 16a2 2 0 012-2h2a2 2 0 012 2v2a2 2 0 01-2 2h-2a2 2 0 01-2-2v-2z" /></svg> Auto Layout
            </h3>
            
            <div className="space-y-4">
              {autoLayoutConfig.deskType !== 'single' && autoLayoutConfig.deskType !== 'double' ? (
                <>
                  <div className={`grid gap-3 ${autoLayoutConfig.deskType === 'gala' ? 'grid-cols-3' : autoLayoutConfig.deskType === 'u_shape' ? 'grid-cols-1' : 'grid-cols-2'}`}>
                    {autoLayoutConfig.deskType !== 'u_shape' && (
                      <div>
                        <label className="text-xs font-bold text-slate-400 uppercase tracking-widest mb-1 block">{autoLayoutConfig.deskType === 'gala' ? 'จำนวนโต๊ะกลม' : autoLayoutConfig.deskType === 'long_table' ? 'จำนวนโต๊ะยาว' : 'จำนวนแถว'}</label>
                        <input type="number" min={1} max={60} value={autoLayoutConfig.tableCount} onChange={(e) => setAutoLayoutConfig({...autoLayoutConfig, tableCount: parseInt(e.target.value) || 0})} className="w-full p-2.5 border border-slate-300 rounded-lg outline-none focus:border-slate-900 font-bold text-slate-800 transition-colors" />
                      </div>
                    )}
                    <div>
                      <label className="text-xs font-bold text-slate-400 uppercase tracking-widest mb-1 block">{autoLayoutConfig.deskType === 'gala' ? 'ที่นั่ง/โต๊ะ' : autoLayoutConfig.deskType === 'long_table' ? 'ที่นั่งต่อฝั่ง' : autoLayoutConfig.deskType === 'u_shape' ? 'ที่นั่งต่อแขนตัวยู' : 'ที่นั่งในแถวแรก (แถวถัดไปเพิ่มทีละ 2)'}</label>
                      <input type="number" min={2} max={40} value={autoLayoutConfig.seatsPerTable} onChange={(e) => setAutoLayoutConfig({...autoLayoutConfig, seatsPerTable: parseInt(e.target.value) || 0})} className="w-full p-2.5 border border-slate-300 rounded-lg outline-none focus:border-slate-900 font-bold text-slate-800 transition-colors" />
                    </div>
                    {autoLayoutConfig.deskType === 'gala' && (
                      <div>
                        <label className="text-xs font-bold text-slate-400 uppercase tracking-widest mb-1 block">{autoLayoutConfig.layoutDirection === 'vertical' ? 'โต๊ะ/แถวลึก' : 'โต๊ะ/แถว'}</label>
                        <input type="number" min={1} max={12} value={autoLayoutConfig.tablesPerRow} onChange={(e) => setAutoLayoutConfig({...autoLayoutConfig, tablesPerRow: parseInt(e.target.value) || 0})} className="w-full p-2.5 border border-slate-300 rounded-lg outline-none focus:border-slate-900 font-bold text-slate-800 transition-colors" />
                      </div>
                    )}
                  </div>
                    <div>
                      <label className="text-xs font-bold text-slate-400 uppercase tracking-widest mb-1 block">ทิศทางการเรียงโต๊ะ</label>
                      <select
                        value={autoLayoutConfig.layoutDirection}
                        onChange={(e) => setAutoLayoutConfig({...autoLayoutConfig, layoutDirection: e.target.value as 'horizontal' | 'vertical'})}
                        className="w-full p-2.5 border border-slate-300 rounded-lg outline-none focus:border-slate-900 font-bold text-slate-800 transition-colors bg-white"
                      >
                        <option value="horizontal">แนวยาว (ซ้ายไปขวา)</option>
                        <option value="vertical">แนวลึก (บนลงล่าง)</option>
                      </select>
                    </div>
                  {(autoLayoutConfig.deskType === 'gala' || autoLayoutConfig.deskType === 'long_table') && (
                    <div>
                      <label className="text-xs font-bold text-slate-400 uppercase tracking-widest mb-1 block">ระยะห่างระหว่างโต๊ะ</label>
                      <input type="number" min={0} value={autoLayoutConfig.spacingX} onChange={(e) => { const v = parseInt(e.target.value) || 0; setAutoLayoutConfig({...autoLayoutConfig, spacingX: v, spacingY: v}); }} className="w-full p-2.5 border border-slate-300 rounded-lg outline-none focus:border-slate-900 font-bold text-slate-800 transition-colors" />
                    </div>
                  )}
                  {autoLayoutConfig.deskType === 'u_shape' && (
                    <div>
                      <label className="text-xs font-bold text-slate-400 uppercase tracking-widest mb-1 block">ชื่อนำหน้าที่นั่ง (เช่น U)</label>
                      <input type="text" value={autoLayoutConfig.deskPrefix} onChange={(e) => setAutoLayoutConfig({...autoLayoutConfig, deskPrefix: e.target.value})} className="w-full p-2.5 border border-slate-300 rounded-lg outline-none focus:border-slate-900 font-bold text-slate-800 transition-colors" />
                    </div>
                  )}
                  <div className="space-y-2">
                    {([
                      ['showCenterTable', autoLayoutConfig.deskType === 'long_table' ? 'วาดตัวโต๊ะยาวระหว่างที่นั่ง' : 'วาดโต๊ะกลมตรงกลางวง', autoLayoutConfig.deskType === 'gala' || autoLayoutConfig.deskType === 'long_table'],
                      ['showStage', 'มีเวที / หน้าห้อง (STAGE)', true],
                      ['showEntrance', 'มีทางเข้า (ENTRANCE)', true],
                    ] as const).filter(([, , visible]) => visible).map(([key, text]) => (
                      <label key={key} className="flex items-center gap-3 p-2.5 border border-slate-200 rounded-lg cursor-pointer hover:bg-slate-50 transition-colors">
                        <input
                          type="checkbox"
                          checked={autoLayoutConfig[key]}
                          onChange={(e) => setAutoLayoutConfig({...autoLayoutConfig, [key]: e.target.checked})}
                          className="w-5 h-5 cursor-pointer"
                        />
                        <span className="text-sm font-bold text-slate-800">{text}</span>
                      </label>
                    ))}
                  </div>
                  <p className="text-xs text-slate-400">หลังสร้างแล้วคลิกแต่ละชิ้นเพื่อแก้ชื่อ ขนาด ล็อก หรือลบได้</p>
                </>
              ) : (
              <>
              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="text-xs font-bold text-slate-400 uppercase tracking-widest mb-1 block">จำนวนโต๊ะทั้งหมด</label>
                  <input type="number" value={autoLayoutConfig.totalDesks} onChange={(e) => setAutoLayoutConfig({...autoLayoutConfig, totalDesks: parseInt(e.target.value) || 0})} className="w-full p-2.5 border border-slate-300 rounded-lg outline-none focus:border-slate-900 font-bold text-slate-800 transition-colors" />
                </div>
                <div>
                  <label className="text-xs font-bold text-slate-400 uppercase tracking-widest mb-1 block">จำนวนโต๊ะต่อแถว</label>
                  <input type="number" value={autoLayoutConfig.desksPerRow} onChange={(e) => setAutoLayoutConfig({...autoLayoutConfig, desksPerRow: parseInt(e.target.value) || 0})} className="w-full p-2.5 border border-slate-300 rounded-lg outline-none focus:border-slate-900 font-bold text-slate-800 transition-colors" />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="text-xs font-bold text-slate-400 uppercase tracking-widest mb-1 block">ทิศทางการเรียงโต๊ะ</label>
                  <select
                    value={autoLayoutConfig.layoutDirection}
                    onChange={(e) => setAutoLayoutConfig({...autoLayoutConfig, layoutDirection: e.target.value as 'horizontal' | 'vertical'})}
                    className="w-full p-2.5 border border-slate-300 rounded-lg outline-none focus:border-slate-900 font-bold text-slate-800 transition-colors bg-white"
                  >
                    <option value="horizontal">แนวยาว (ซ้ายไปขวา)</option>
                    <option value="vertical">แนวลึก (บนลงล่าง)</option>
                  </select>
                </div>
                <div>
                  <label className="text-xs font-bold text-slate-400 uppercase tracking-widest mb-1 block">ประเภทโต๊ะ</label>
                  <select
                    value={autoLayoutConfig.deskType}
                    onChange={(e) => setAutoLayoutConfig({...autoLayoutConfig, deskType: e.target.value as typeof autoLayoutConfig.deskType})}
                    className="w-full p-2.5 border border-slate-300 rounded-lg outline-none focus:border-slate-900 font-bold text-slate-800 transition-colors bg-white"
                  >
                    <option value="single">โต๊ะเดี่ยว (Single)</option>
                    <option value="double">โต๊ะคู่ (Double)</option>
                    <option value="gala">โต๊ะกลม (จัดเลี้ยง / ประชุม)</option>
                    <option value="long_table">โต๊ะยาว (งานเลี้ยง / อบรมกลุ่ม)</option>
                    <option value="u_shape">โต๊ะประชุมตัวยู (U-Shape)</option>
                    <option value="theater">โรงละคร / หอประชุม (แถวโค้ง)</option>
                  </select>
                </div>
              </div>
              
              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="text-xs font-bold text-slate-400 uppercase tracking-widest mb-1 block">ระยะห่างแนวยาว (X)</label>
                  <input type="number" value={autoLayoutConfig.spacingX} onChange={(e) => setAutoLayoutConfig({...autoLayoutConfig, spacingX: parseInt(e.target.value) || 0})} className="w-full p-2.5 border border-slate-300 rounded-lg outline-none focus:border-slate-900 font-bold text-slate-800 transition-colors" />
                </div>
                <div>
                  <label className="text-xs font-bold text-slate-400 uppercase tracking-widest mb-1 block">ระยะห่างแนวลึก (Y)</label>
                  <input type="number" value={autoLayoutConfig.spacingY} onChange={(e) => setAutoLayoutConfig({...autoLayoutConfig, spacingY: parseInt(e.target.value) || 0})} className="w-full p-2.5 border border-slate-300 rounded-lg outline-none focus:border-slate-900 font-bold text-slate-800 transition-colors" />
                </div>
              </div>

              <div>
                <label className="text-xs font-bold text-slate-400 uppercase tracking-widest mb-1 block">ชื่อนำหน้าโต๊ะ (เช่น T, A, B)</label>
                <input type="text" value={autoLayoutConfig.deskPrefix} onChange={(e) => setAutoLayoutConfig({...autoLayoutConfig, deskPrefix: e.target.value})} className="w-full p-2.5 border border-slate-300 rounded-lg outline-none focus:border-slate-900 font-bold text-slate-800 transition-colors" />
              </div>
              </>
              )}
            </div>

            <div className="mt-6 flex justify-end gap-2">
              <button
                onClick={() => setShowAutoLayoutModal(false)}
                className="px-4 py-2 text-slate-500 font-bold hover:bg-slate-100 rounded-lg transition-colors text-sm uppercase"
              >
                Cancel
              </button>
              <button
                onClick={handleAutoLayout}
                className="px-5 py-2 bg-slate-900 text-white font-bold rounded-lg hover:bg-slate-800 transition-colors text-sm uppercase"
              >
                Generate Layout
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}