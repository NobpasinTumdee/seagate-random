# PROMPT สำหรับ Claude CLI — Seagate Team Building 2027 · Golden Lucky Draw

> วิธีใช้: วางไฟล์นี้ไว้ในโฟลเดอร์ว่าง แล้วสั่ง Claude CLI ว่า
> `อ่าน lucky-draw-prompt.md ทั้งไฟล์ แล้วสร้างโปรเจกต์ตามนั้นทีละ phase จนครบ`

---

## 0. บทบาทและวิธีทำงาน

คุณคือ Senior Frontend Engineer ที่ถนัด motion design และ game feel ด้วย
งานนี้คือสร้างเว็บสุ่มผู้โชคดีแจกรางวัล (เงินสด / ทองคำ / สิ่งของ) ที่จะใช้จริงบนเวทีงานปีใหม่ Seagate Team Building 2027

**ลำดับความสำคัญ (ห้ามสลับ):**
1. ผลสุ่มต้องถูกต้อง ยุติธรรม ตรวจสอบย้อนหลังได้ และไม่หายแม้ browser ปิดหรือ refresh
2. ไม่มีบัคที่ทำให้สุ่มซ้ำ สุ่มเบิ้ล หรือได้ผลคนละคนกับที่บันทึก
3. ลุ้น อลังการ สวย
4. ฟีเจอร์เสริม

**กฎการทำงาน:**
1. อ่านไฟล์นี้ให้จบก่อนเขียนโค้ด แล้วคัดลอกเนื้อหาไปเป็น `docs/SPEC.md`
2. สร้าง `docs/PROGRESS.md` เป็น checklist ตาม phase (หัวข้อ 23) และอัปเดตทุกครั้งที่จบ phase
3. ถ้า spec ส่วนไหนไม่ชัด ให้เลือกทางที่ปลอดภัยต่อความถูกต้องของผลสุ่มไว้ก่อน แล้วจดเหตุผลลง `docs/DECISIONS.md` ไม่ต้องหยุดถาม
4. จบแต่ละ phase ต้องรัน `npm run typecheck && npm run lint && npm test && npm run build` ให้ผ่านหมดก่อนไป phase ถัดไป
5. core logic ทุกตัวต้องมี unit test ห้ามข้าม

---

## 1. บริบทการใช้งานจริง

- ใช้โน้ตบุ๊ก 1 เครื่องต่อจอโปรเจกเตอร์หรือ LED แบบ 16:9 (ออกแบบที่ 1920×1080 และต้องดูได้ที่ 1366×768) บน Chrome desktop
- ผู้ดำเนินเกม (host) กดเองบนเครื่องนั้น ใช้ได้ทั้งคีย์บอร์ด เมาส์ และ presenter clicker
- ผู้ชมเห็นจอเดียวกับ host ดังนั้นปุ่มควบคุมต้องซ่อนได้และไม่รกตา
- รายชื่อพนักงานมีหลักร้อยถึงหลักพัน ต้องรองรับอย่างน้อย 5,000 คนโดยไม่หน่วง
- ไม่มี backend ข้อมูลทั้งหมดเก็บใน browser (IndexedDB) แล้ว deploy เป็น static site บน Netlify หรือรัน `npm run preview` บนเครื่องที่ใช้ในงานก็ได้
- เน็ตหน้างานอาจไม่เสถียร asset ทั้งหมด (ฟอนต์ เสียง รูป) ต้อง bundle มากับโปรเจกต์ ห้ามโหลดจาก CDN

---

## 2. Tech stack และข้อจำกัด

- **Vite + React 18 + TypeScript** เปิด `strict: true` และ `noUncheckedIndexedAccess: true`
- **Styling:** CSS ล้วน (CSS Modules + CSS custom properties) ห้ามใช้ Tailwind หรือ UI library
- **Dependencies ที่อนุญาต:** `react-router-dom` (ใช้ `HashRouter` เพื่อให้ host บน static ได้ไม่ต้องตั้ง redirect), `idb`, `@fontsource/orbitron`, `@fontsource/kanit`, `@fontsource/share-tech-mono`, `canvas-confetti` (หรือจะเขียน particle system เองก็ได้)
- **Dev dependencies:** `vitest`, `fake-indexeddb`, `eslint` + `typescript-eslint` + `eslint-plugin-react-hooks`
- **เสียง:** สังเคราะห์เองด้วย Web Audio API ไม่ต้องมีไฟล์เสียง แต่ให้รองรับการใช้ไฟล์เสียงแทนได้ (ดูหัวข้อ 19)
- **ห้ามใช้ `Math.random()` ในโค้ดที่เกี่ยวกับการเลือกผู้ชนะ** ให้บังคับด้วย ESLint `no-restricted-properties` ในโฟลเดอร์ `src/core/draw/**` ส่วนเอฟเฟคภาพ (เช่น ชื่อหลอกที่วิ่งผ่าน) ใช้ RNG แยกได้ แต่ห้ามมีผลต่อการเลือกผู้ชนะเด็ดขาด
- ห้ามใช้ `window.alert/confirm/prompt` เพราะจะทำให้หลุดจาก fullscreen และหน้าตาไม่เข้าธีม ให้ใช้ modal ของแอปเองทั้งหมด

---

## 3. โครงสร้างโปรเจกต์

```
src/
  core/                 # pure TypeScript ห้าม import React — ทดสอบด้วย vitest
    draw/rng.ts               # secureRandomInt
    draw/eligibility.ts       # คำนวณผู้มีสิทธิ์
    draw/drawService.ts       # pick + commit
    import/rosterParser.ts
    import/exclusionParser.ts
    round/roundEngine.ts      # หา slot ถัดไป, ตรวจรอบจบ, resume
    round/prizePlan.ts        # สร้าง/validate ชุดรางวัล, tier fill
    reveal/revealPlan.ts      # สร้างลำดับฉากลุ้นจากผู้ชนะที่สุ่มแล้ว
    export/exportJson.ts
    export/exportCsv.ts
    export/backup.ts
    format/prizeLabel.ts      # แปลง Prize → ข้อความ th/en, รวมยอด
  db/                   # schema IndexedDB, repositories, transaction helpers
  state/                # stage state machine (useReducer), contexts
  i18n/                 # th.ts, en.ts, LanguageProvider, useT()
  audio/                # AudioEngine (synth + file override)
  fx/                   # canvas background, confetti/fireworks, glitch, light beams
  stage/                # หน้าเวที + component ของแต่ละฉากลุ้น
  pages/                # Setup, Roster, History, Settings, Summary, DevSimulate
  components/           # Button, Modal, Toast, FitText, HostBar, FileDrop ...
  styles/               # tokens.css, global.css, print.css
public/
  sample/               # ข้อมูลทดสอบ (ข้อมูลปลอมเท่านั้น)
  brand/                # (ว่างไว้) ผู้ใช้จะใส่ logo.png / logo.svg เอง
  sounds/               # (ว่างไว้) ไฟล์เสียงทดแทน optional
docs/
```

---

## 4. Data model (TypeScript)

```ts
// ข้อมูลพนักงานจากไฟล์ JSON
export interface Employee {
  Team: string;
  GID: string;        // เก็บเป็น string เสมอ เพื่อรักษาเลข 0 นำหน้า
  Employee: string;
  Job_Name: string;
  Level: string;
}

export type PrizeType = 'cash' | 'gold' | 'item';
export type GoldUnit = 'salung' | 'baht' | 'gram';   // 1 บาททอง = 4 สลึง

export interface Prize {
  type: PrizeType;
  cashAmount?: number;   // บาท (จำนวนเต็ม > 0)
  goldQty?: number;      // เช่น 0.5, 1, 2
  goldUnit?: GoldUnit;
  itemName?: string;     // ชื่อสิ่งของ (ภาษาไทย/ตามที่พิมพ์)
  itemNameEn?: string;   // optional
  note?: string;         // เช่น "สนับสนุนโดยคุณ X"
}

export interface PrizeSlot { rank: number; prize: Prize; }   // rank 1 = รางวัลใหญ่สุด

export type RepeatPolicy = 'exclude' | 'include' | 'ask';
export type DrawStatus = 'revealing' | 'confirmed' | 'forfeited' | 'voided';
export type EligibilityDecision = 'pending' | 'keep' | 'remove';

export interface EventSettings {
  eventTitle: string;                 // ค่าเริ่มต้น "Seagate Team Building 2027 · Golden Lucky Draw"
  repeatPolicy: RepeatPolicy;         // ค่าเริ่มต้น 'ask'
  forfeitedCanWinAgain: boolean;      // ค่าเริ่มต้น false
  stageTimings: StageTimingMap;       // รอบ 2: ความเร็ว / auto|space / hold ของแต่ละฉาก (ดูหัวข้อ 25)
  defaultBatchPacing: PacingRule[];   // รอบ 2: กฎจังหวะเริ่มต้นของรอบแบบชุด
  defaultSinglePacing: PacingStyle;   // รอบ 2: จังหวะเริ่มต้นของสุ่มเดี่ยว
  // singlePreset, batchPreset, dramaticTopRanks, advanceMode: เลิกใช้แล้ว เก็บไว้แปลงข้อมูลเก่าเท่านั้น
  customReveal: CustomRevealConfig;
  batchFlow: 'step' | 'continuous';   // จบหนึ่งคนแล้วรอกด หรือไหลต่อทั้งชุด
  continuousDelaySec: number;         // ค่าเริ่มต้น 6
  stageCallTimerSec: number;          // ค่าเริ่มต้น 30
  effectsQuality: 'high' | 'medium' | 'low';
}

export interface LuckyEvent {
  id: string; name: string; createdAt: string;
  isRehearsal: boolean;
  settings: EventSettings;
}

export interface Round {
  id: string; eventId: string;
  mode: 'single' | 'batch';
  title?: string;
  slots: PrizeSlot[];
  revealSequence: number[];           // ลำดับ rank ที่จะประกาศ เช่น [10,9,...,1]
  equalPrize: boolean;
  settingsSnapshot: EventSettings;    // ค่าตอนเริ่มรอบ
  status: 'in_progress' | 'completed' | 'cancelled';
  createdAt: string; completedAt?: string; cancelReason?: string;
}

export interface DrawRecord {
  id: string; eventId: string; roundId: string;
  rank: number; prize: Prize;
  winner: Employee;                   // snapshot ข้อมูล ณ ตอนสุ่ม
  status: DrawStatus;
  eligibilityDecision: EligibilityDecision;
  eligibleCount: number;
  poolGids: string[];                 // GID ของผู้มีสิทธิ์ทั้งหมดตอนสุ่ม เรียงแล้ว (ใช้ตรวจสอบ + resume)
  pickedIndex: number;                // poolGids[pickedIndex] === winner.GID
  poolHash: string;                   // SHA-256 ของ poolGids.join('\n')
  rngMethod: 'crypto.getRandomValues/rejection-sampling';
  drawnAt: string; revealedAt?: string;
  statusChangedAt?: string; statusReason?: string;
  replacesDrawId?: string;            // กรณีสุ่มใหม่แทนคนสละสิทธิ์
  isRehearsal: boolean;
}
```

ทุก timestamp เก็บเป็น ISO UTC แล้วแสดงผลตามภาษา (th → `th-TH` แบบ พ.ศ., en → `en-GB`) โซนเวลา Asia/Bangkok

---

## 5. IndexedDB

- DB name `seagate-lucky-draw` version 1 ใช้ `idb` พร้อม `upgrade()` ที่รองรับการเพิ่ม version ในอนาคต
- Object stores:
  - `events` (keyPath `id`)
  - `rosters` (keyPath `eventId`) → `{ eventId, employees: Employee[], importedAt, sourceFileName, report }`
  - `exclusions` (keyPath `eventId`) → `{ eventId, gids: string[], updatedAt, sources: string[] }`
  - `rounds` (keyPath `id`, index `eventId`, `status`)
  - `draws` (keyPath `id`, index `eventId`, `roundId`, `status`, `drawnAt`)
  - `prizePresets` (keyPath `id`) — ชุดรางวัลที่บันทึกไว้ใช้ซ้ำ
  - `meta` (keyPath `key`) — `activeEventId`, `schemaVersion`
- การเขียนที่แตะหลาย store ต้องอยู่ใน transaction เดียวกันเสมอ
- เรียก `navigator.storage.persist()` ตอนเปิดแอป เพื่อกัน browser ลบข้อมูลทิ้ง
- **State ของเกมทั้งหมดต้อง derive จาก DB** (เช่น slot ถัดไป คนที่ได้ไปแล้ว รอบที่ค้าง) ห้ามพึ่ง counter ใน memory เพียงอย่างเดียว เพื่อให้ refresh แล้วกลับมาถูกต้อง
- localStorage ใช้เฉพาะค่าแสดงผล: `luckydraw.lang` (`th`/`en`), `luckydraw.volume`, `luckydraw.muted`

---

## 6. Import รายชื่อพนักงาน (Roster)

- หน้า Setup มีช่องลากวางไฟล์ / เลือกไฟล์ `.json`
- รูปแบบไฟล์เป็น array ของ object แบบนี้

```json
[
  { "Team": "Team Name1", "GID": "123456", "Employee": "John Doe", "Job_Name": "Engineer II", "Level": "P2" }
]
```

**Validation (`rosterParser.ts` ต้องเป็น pure function มี test ครบ):**
- ตัด UTF-8 BOM ออกก่อน parse ถ้า JSON ผิดให้แสดงข้อความ error ที่อ่านเข้าใจได้
- ต้องเป็น array ที่ไม่ว่าง
- จับคู่ชื่อ key แบบไม่สนตัวพิมพ์เล็กใหญ่ ช่องว่าง และ `_` (เช่น `gid`, `Job Name`, `job_name` ใช้ได้)
- `GID` เป็น number ได้ แต่ให้แปลงเป็น string แล้ว trim และขึ้นคำเตือนว่าเลข 0 นำหน้าอาจหายไปแล้ว ถ้า `GID` ว่าง ให้ถือว่าแถวนั้นไม่ถูกต้อง
- `Employee` ห้ามว่าง ส่วน `Team`, `Job_Name`, `Level` ว่างได้ (แสดงเป็น "–") แต่ให้ขึ้นคำเตือน
- trim ทุก field และตัดช่องว่างซ้ำ
- GID ซ้ำ: เก็บแถวแรกไว้ แล้วแสดงรายการซ้ำใน report ถ้า GID ซ้ำแต่ชื่อไม่ตรงกัน ให้ไฮไลต์สีแดงให้ host ตรวจ
- เก็บไว้แค่ 5 field ข้างต้น field อื่นให้ข้าม
- ก่อนบันทึกต้องแสดง **Import Report**: จำนวนทั้งหมด / ใช้ได้ / ซ้ำ / ผิดรูปแบบ (พร้อมเหตุผลรายแถว), จำนวนคนแยกตามทีม, ตาราง preview 20 แถวแรก แล้วจึงกด "ยืนยันนำเข้า"
- ถ้าเปลี่ยน roster ระหว่างงาน (มีคนได้รางวัลไปแล้ว) ให้เตือนก่อน ประวัติเดิมยังอยู่ครบเพราะเก็บ snapshot ไว้ และการตัดสิทธิ์อ้างอิงจาก GID
- สร้าง `.gitignore` ที่กัน `data/`, `*.real.json`, `employees*.json` (ยกเว้น `public/sample/`) ไม่ให้ข้อมูลพนักงานจริงหลุดขึ้น GitHub ข้อมูลจริงต้องนำเข้าผ่าน UI เท่านั้น ห้าม bundle ไปกับโค้ด

---

## 7. Import รายชื่อยกเว้น (Exclusion list)

- ใช้กันคนที่ไม่ให้มีสิทธิ์สุ่ม (เช่น ผู้บริหาร คณะกรรมการ หรือคนที่ได้รางวัลจากกิจกรรมอื่นไปแล้ว)
- `exclusionParser.ts` ต้องรับได้ทุกรูปแบบต่อไปนี้:
  1. array ของ Employee object แบบเดียวกับ roster
  2. array ของ GID (string หรือ number)
  3. ไฟล์ export ผู้ได้รางวัลจากแอปนี้เอง (อ่านจาก `winners[].GID`)
- ตอน import ให้เลือกได้ว่าจะ **รวมกับของเดิม** หรือ **แทนที่ของเดิม**
- แสดงผล: ตรงกับ roster กี่คน / ไม่พบใน roster กี่คน (พร้อมรายการ GID)
- หน้า Roster ต้องกดยกเว้นหรือยกเลิกการยกเว้นรายคนด้วยมือได้

---

## 8. กติกาผู้มีสิทธิ์ (Eligibility) — หัวใจของความถูกต้อง

`getEligiblePool(roster, exclusions, drawsOfEvent, currentRoundId, settings): Employee[]` ต้องเป็น pure function

```
blocked GIDs =
  1) exclusions ทั้งหมด
  2) draws ในรอบปัจจุบันที่ status ∈ {revealing, confirmed, forfeited}   // ในรอบเดียวกันห้ามซ้ำเสมอ
  3) draws ในงานนี้ที่ status ∈ {revealing, confirmed} และ eligibilityDecision ≠ 'keep'
  4) draws ที่ status = forfeited และ settings.forfeitedCanWinAgain = false
  (voided ไม่นับ — คนนั้นกลับมามีสิทธิ์)
eligible = roster − blocked แล้ว sort ตาม GID (ใช้ localeCompare แบบ numeric เพื่อให้ลำดับคงที่)
```

**นโยบายได้ซ้ำ (repeatPolicy)** ตั้งได้ในหน้า Setup/Settings ก่อนเริ่มเกม:
- `exclude` — ได้แล้วหมดสิทธิ์ทั้งงาน (ระบบตั้ง decision = `remove` ให้อัตโนมัติ)
- `include` — ได้แล้วยังมีสิทธิ์ลุ้นรอบถัดไป (decision = `keep` อัตโนมัติ)
- `ask` (ค่าเริ่มต้น) — ถามหลังสุ่มได้แต่ละครั้ง (decision = `pending` จนกว่าจะตอบ)

**ขั้นตอนเมื่อเป็นโหมด `ask`:**
- โหมดสุ่มเดี่ยว: หลังประกาศผลเสร็จ ให้ขึ้น modal เล็กมุมจอสำหรับ host ว่า "ให้ {ชื่อ} มีสิทธิ์ลุ้นรางวัลถัดไปหรือไม่?" มีปุ่ม [ไม่ให้สิทธิ์] [ให้สิทธิ์ต่อ] และ checkbox "ใช้คำตอบนี้กับทุกคนตลอดงาน" ถ้าติ๊กจะเปลี่ยน repeatPolicy ให้เลย
- โหมดชุด: ระหว่างชุดยังไม่ถาม (ในชุดเดียวกันห้ามซ้ำอยู่แล้ว) แต่หน้าสรุปตอนจบชุดจะมี checklist "ให้สิทธิ์ลุ้นต่อ" รายคน แล้วกดบันทึกทีเดียว
- **ถ้ายังมี decision = `pending` ค้างอยู่ ห้ามเริ่มสุ่มครั้งใหม่** ปุ่มสุ่มต้องเปิดคำถามนั้นขึ้นมาให้ตอบก่อน (ถ้า refresh หน้า คำถามต้องกลับมาด้วย) และระหว่างที่ยังไม่ตอบ ให้นับ `pending` เป็นไม่มีสิทธิ์ไว้ก่อน
- ถ้าเปลี่ยน repeatPolicy กลางงาน ให้ถามว่า "จะใช้กับผู้ได้รางวัลก่อนหน้าด้วยหรือไม่" แล้วอัปเดต decision ของ record เดิมตามที่ตอบ
- หน้า History ต้องเปลี่ยน decision รายคนได้ (กรณีกดพลาด)

---

## 9. ระบบสุ่ม (RNG + Commit-before-reveal)

### 9.1 RNG
```ts
export function secureRandomInt(maxExclusive: number): number {
  if (!Number.isInteger(maxExclusive) || maxExclusive <= 0 || maxExclusive > 2 ** 32) {
    throw new RangeError('invalid maxExclusive');
  }
  const RANGE = 2 ** 32;
  const limit = RANGE - (RANGE % maxExclusive);   // rejection sampling กัน modulo bias
  const buf = new Uint32Array(1);
  for (;;) {
    crypto.getRandomValues(buf);
    const v = buf[0]!;
    if (v < limit) return v % maxExclusive;
  }
}
```

### 9.2 ลำดับการสุ่มหนึ่งครั้ง (`drawService.ts`)
1. state machine ต้องอยู่ที่ `ready` ถ้าไม่ใช่ให้ return ทันที (กันกดเบิ้ล)
2. เปลี่ยน state เป็น `drawing` แล้ว disable ทุก input ที่สั่งสุ่มได้
3. คำนวณ `eligible` จาก DB ล่าสุด ถ้า `eligible.length === 0` ให้แจ้ง error และกลับไป `ready`
4. `pickedIndex = secureRandomInt(eligible.length)` แล้ว `winner = eligible[pickedIndex]`
5. สร้าง DrawRecord ที่ `status = 'revealing'` พร้อม `poolGids`, `poolHash` (ใช้ `crypto.subtle.digest('SHA-256')`) และ `eligibleCount` จากนั้น **await ให้ transaction commit สำเร็จก่อน**
6. ถ้าเขียน DB ไม่สำเร็จ ห้ามแสดงผล ให้แจ้ง error แล้วกลับไป `ready`
7. เปลี่ยน state เป็น `revealing` แล้วเล่นฉากลุ้นด้วยผลที่สุ่มได้แล้ว (**แอนิเมชันเป็นแค่การแสดงผล ไม่มีผลต่อการเลือกผู้ชนะ**)
8. เมื่อถึงฉาก final ให้อัปเดต `status = 'confirmed'` และ `revealedAt`

### 9.3 การสุ่มแบบชุด
- สุ่มทีละ slot ตอนที่ slot นั้นเริ่ม (ไม่สุ่มล่วงหน้าทั้งชุด) pool ของ slot ถัดไปจะตัดคนที่ได้ในชุดนี้ออกตามข้อ 8
- slot ถัดไป = rank แรกใน `revealSequence` ที่ยังไม่มี draw ที่ status ∈ {revealing, confirmed}
- รอบจะจบเมื่อทุก slot มี draw ที่ `confirmed` แล้ว จากนั้นอัปเดต round เป็น `completed`
- ก่อนเริ่มรอบ ถ้าจำนวนรางวัลมากกว่าจำนวนผู้มีสิทธิ์ ต้องบล็อกไม่ให้เริ่ม แล้วแสดงตัวเลขให้เห็นชัด

### 9.4 ความโปร่งใสบนจอ
- มุมจอระหว่างสุ่มแสดงข้อความเล็กๆ ว่า "สุ่มจากผู้มีสิทธิ์ 523 คน • crypto.getRandomValues"
- หน้า History มีปุ่ม "ตรวจสอบ" ต่อ record ที่จะคำนวณ hash ของ `poolGids` ใหม่เทียบกับ `poolHash` และเช็กว่า `poolGids[pickedIndex] === winner.GID` แล้วแสดง ✓ หรือ ✗

---

## 10. โหมด 1 — สุ่มเดี่ยว (Single)

- เลือกประเภทรางวัล: **เงินสด** (กรอกจำนวนบาท) / **ทองคำ** (มีปุ่มลัด ครึ่งสลึง, 1 สลึง, 2 สลึง, 1 บาท หรือกรอกเองพร้อมเลือกหน่วย สลึง/บาท/กรัม) / **สิ่งของ** (พิมพ์ชื่อ)
- มีช่องชื่อรางวัลหรือหมายเหตุ (optional) เช่น "รางวัลพิเศษจาก MD"
- กด "สุ่ม" ได้ทันที (ระบบจะสร้าง Round ที่มี 1 slot ให้)
- ใช้ preset ลุ้นแบบ `epic` เป็นค่าเริ่มต้น และฉาก final แบบ **Grand** (ดูหัวข้อ 12)
- หลังประกาศผลแล้ว host bar มีปุ่ม [รับทราบ / กลับหน้าหลัก] [สละสิทธิ์ & สุ่มใหม่] [สุ่มอีกคน รางวัลเดิม] [Export รอบนี้]

---

## 11. โหมด 2 — สุ่มเป็นชุด (Batch)

**Prize Plan Editor:**
- จำนวนผู้โชคดี N (1–500)
- รูปแบบรางวัล:
  - **(a) เท่ากันทุกคน** — กรอกรางวัลชุดเดียวใช้กับทุกคน
  - **(b) กำหนดตามลำดับ** — ตาราง rank 1..N กำหนดรางวัลรายแถว (เงินสด/ทอง/สิ่งของ) พร้อมเครื่องมือ **Tier quick fill** เช่น "อันดับ 1 = ทอง 1 บาท", "อันดับ 2–3 = ทอง 2 สลึง", "อันดับ 4–10 = เงินสด 1,000" แล้วระบบกระจายลงตารางให้
- ลำดับการประกาศ: **จากรางวัลเล็กไปใหญ่ (N → 1)** เป็นค่าเริ่มต้น หรือ 1 → N
- ชื่อชุด (optional) และปุ่ม "บันทึกเป็น preset" เพื่อใช้ซ้ำ
- แสดงยอดรวม: เงินสดรวม, ทองรวม (แปลงบาท/สลึงรวมกัน โดย 1 บาท = 4 สลึง ส่วนกรัมแยกไว้ไม่แปลง), จำนวนสิ่งของ
- Validation: ทุก rank ต้องมีรางวัลครบ, จำนวนเงินต้องเป็นจำนวนเต็มบวก, ปริมาณทองต้อง > 0, ชื่อสิ่งของห้ามว่าง, N ≤ จำนวนผู้มีสิทธิ์
- ถ้ารางวัลเท่ากันทุกคน ให้แสดงว่า "ผู้โชคดีคนที่ 3" แทน "อันดับ 3"

**Flow:**
- `batchFlow = 'step'`: จบหนึ่งคนแล้วค้างผลไว้ รอ host กด "ถัดไป"
- `batchFlow = 'continuous'`: กดครั้งเดียวแล้วไหลจนจบชุด ค้างผลแต่ละคน `continuousDelaySec` วินาทีพร้อมวงนับถอยหลัง กด P เพื่อหยุดชั่วคราวหรือเล่นต่อได้
- *(แก้ในรอบ 2)* preset ความเร็ว และการเดินฉากของแต่ละอันดับมาจาก `round.pacing` (ดูหัวข้อ 25)
- ระหว่างเล่นชุด ให้มีแถบ **Prize Rail** ด้านล่างจอแสดงทุก slot: ช่องที่ประกาศแล้วโชว์ชื่อ ส่วนช่องที่ยังไม่ประกาศโชว์รางวัลและ "?" เรืองแสง พร้อมข้อความ "รางวัลที่ 7 จาก 10"
- มี Round ที่ `in_progress` ได้ทีละรอบเท่านั้น ถ้าจะเริ่มรอบใหม่ต้องเล่นให้จบหรือ "ยกเลิกรอบ" ก่อน

---

## 12. Reveal Engine — ระบบลุ้น

### 12.1 หลักการ
- เมื่อได้ผู้ชนะและบันทึกลง DB แล้ว ให้เรียก `buildRevealPlan(winner, pool, config, fxRng)` ซึ่งเป็น pure function มี test เพื่อสร้างลำดับฉากทั้งหมดล่วงหน้า แล้วค่อยให้ player เล่นตาม plan
- **Evidence Board (HUD)** เป็นแผงที่อยู่บนจอตลอดการลุ้น แสดงเบาะแสที่เปิดแล้ว: รางวัล / ทีม ? / Level ? / ตำแหน่ง ? / GID `_ _ 3 _ _ 7` / **"ยังเหลือผู้เข้าข่าย XX คน"** ทุกฉากคำใบ้จะเติมข้อมูลลง board นี้
- **ตัวนับผู้เข้าข่าย (Candidate counter)** คำนวณจริงจาก pool ตอนสุ่ม โดยกรองตามเบาะแสที่เปิดแล้ว ตัวเลขจะลดลงทีละขั้น เช่น 523 → 48 → 12 → 3 ทั้งลุ้นและพิสูจน์ได้ว่าสุ่มจริง
- invariant ที่ต้องมี test: ผู้ชนะต้องอยู่ใน candidates ทุกขั้น และจำนวน candidates ต้องไม่เพิ่มขึ้น

### 12.2 ฉาก (Stages)

**ฉากเปิด (อยู่ต้นเสมอ)**
- `prize` — **Prize Showcase:** "รางวัลถัดไปคือ…" ถ้าเป็นเงินสดให้ตัวเลขหมุนแบบมิเตอร์ (odometer) จาก 0 ขึ้นไปถึงยอดจริง ถ้าเป็นทองให้แท่งทองหมุนแบบ 3D ด้วย CSS พร้อมประกายทอง ถ้าเป็นสิ่งของให้กล่องของขวัญเปิดออก เสียง whoosh + impact
- `charge` — **Energy Charge:** แถบพลังงานชาร์จพร้อม particle ถูกดูดเข้ากลางจอ เสียง riser กับ heartbeat เร็วขึ้นเรื่อยๆ แล้วนับ 3‑2‑1

**ฉากคำใบ้ (เปิดเบาะแสจริง สลับลำดับได้)**
- `team` — **Team Roulette:** วงล้อที่แบ่งช่องตามทีมของ candidates **ขนาดช่องเป็นสัดส่วนกับจำนวนคนในทีม** (ตรงกับโอกาสจริง) แล้วหยุดที่ทีมผู้ชนะ ถ้ามีมากกว่า 16 ทีมให้เปลี่ยนเป็น slot reel ของชื่อทีมแทน เสียง tick ต้องตรงกับจังหวะที่ผ่านแต่ละช่อง (คำนวณจากมุมใน rAF) หยุดแล้วค้าง 2 วินาทีพร้อมข้อความ "ทีม {Team} เตรียมเฮ!" ให้ทีมในงานได้ส่งเสียงเชียร์
- `level` — **Split-flap Board:** ป้ายแบบสนามบินพลิกตัวอักษรจนเป็น Level ของผู้ชนะ เสียงพลิกป้ายแบบ clack
- `job` — **Decrypt:** ตัวอักษรสุ่มแบบ hacker ค่อยๆ ถอดรหัสเป็น Job_Name ทีละตัว
- `gid` — **GID Digit Lock:** วงล้อตัวเลขหมุนแล้วล็อกทีละหลัก (ซ้าย→ขวา, ขวา→ซ้าย หรือสุ่มตำแหน่ง) ทุกครั้งที่ล็อกจะมีเสียง clunk แสงแฟลช 80ms และจอสั่นเบาๆ **หลักสุดท้ายของแต่ละช่วงให้หมุนช้าลงแบบ slow-mo มีเสียงกลองรัว และให้วงล้อเลยตัวเลขที่ถูกไปหนึ่งช่องแล้วถอยกลับ (near-miss)** GID แบ่งเปิดเป็นหลายช่วงสลับกับคำใบ้อื่นได้ (ดู 12.3)

**ฉากไคลแมกซ์ (เลือกหนึ่งแบบ หรือสุ่ม)**
- `reel` — **Name Slot Reel:** รีลชื่อของ candidates (ไม่เกิน 60 ชื่อและต้องมีผู้ชนะอยู่ด้วย) หมุนเร็วแล้วค่อยๆ ช้าลง ถ้าเปิด **fake-out** รีลจะหยุดที่ชื่อหลอก (สุ่มจาก candidates ที่ไม่ใช่ผู้ชนะ) ราว 0.8 วินาที แล้วมี glitch พร้อมข้อความ "SYSTEM OVERRIDE" ก่อนเลื่อนต่อไปหยุดที่ผู้ชนะ (ต้องมี candidates อย่างน้อย 2 คน)
- `grid` — **Elimination Grid:** กระเบื้องชื่อของ candidates เรียงเต็มจอ (ถ้าเกิน 120 คนให้สุ่มตัวอย่างมาโดยต้องมีผู้ชนะ แล้วแสดง "+N") แสงเลเซอร์สแกนแล้วกระเบื้องดับเป็นระลอก 3–5 ครั้งจนเหลือหนึ่งเดียว (ต้องมีอย่างน้อย 4 คน)
- `finalists` — **Final Three:** การ์ดคว่ำ 3 ใบ (ผู้ชนะ + ตัวหลอก 2 คนจาก candidates) เปิดตัวหลอกทีละใบ "ไม่ใช่…" จนเหลือใบสุดท้าย (ต้องมีอย่างน้อย 3 คน)
- `decode` — **Name Decrypt:** ชื่อค่อยๆ ถอดรหัสทีละตัวอักษร ใช้ได้เสมอแม้เหลือ candidate คนเดียว
- ลำดับ fallback เมื่อ candidates ไม่พอ: grid → finalists → reel → decode
- ระหว่างไคลแมกซ์ให้พื้นหลังเต้นตามจังหวะหัวใจที่เร็วขึ้นเรื่อยๆ และมีข้อความลุ้นแบบสุ่มจาก i18n เช่น "ใครกันนะ…", "หัวใจจะวาย!", "ทีมไหนจะได้เฮ!"

**ฉากปิด (อยู่ท้ายเสมอ)**
- `final` — **Winner Reveal:** แสงขาววาบ คลื่นกระแทก (shockwave) ลำแสงสองข้างหมุนเข้าหาการ์ด พลุและ confetti สีเขียว/ทอง/ขาว เสียงแตรประกาศ (fanfare) การ์ดผู้ชนะแสดงชื่อตัวใหญ่ (FitText ไม่ล้นกรอบ), GID เต็ม, Team, Job_Name, Level และรางวัลตัวใหญ่พร้อมไอคอน แล้วค้างไว้จนกว่า host จะกด
- **Grand variant** ใช้กับโหมดสุ่มเดี่ยวและอันดับ 1 ของชุด: พลุยาว 6–8 วินาที, ฝนทอง, light show, วงแสงหมุนรอบการ์ด, ตัวอักษรชื่อเด้งเข้ามาทีละตัว

### 12.3 Preset และการสลับลำดับ

| Preset | ลำดับฉาก | เวลาโดยประมาณ |
|---|---|---|
| `quick` (เร็ว) | prize → charge (สั้น) → reel → final | 8–12 วิ |
| `standard` (มาตรฐาน) | prize → charge → team → gid (ครึ่งแรก) → reel หรือ decode → final | 20–30 วิ |
| `epic` (จัดเต็ม) | prize → charge → [team, level, job สลับลำดับ แทรกด้วย gid ทีละช่วง] → ไคลแมกซ์แบบสุ่ม (reel+fake-out / grid / finalists) → final | 45–70 วิ |
| `custom` (กำหนดเอง) | เปิด/ปิดแต่ละฉาก, จัดลำดับ, เปิด "สลับลำดับคำใบ้อัตโนมัติ", เลือกไคลแมกซ์, ความเร็ว 0.5×–2× | – |

**กฎของ `buildRevealPlan`:**
1. `prize` อยู่แรกเสมอ และ `final` อยู่ท้ายเสมอ
2. ถ้าเปิดสลับลำดับ ให้ shuffle คำใบ้ที่ไม่ใช่ gid ด้วย fxRng แล้วแบ่งตำแหน่งหลักของ GID เป็นช่วงๆ แทรกระหว่างคำใบ้ เช่น `gid(2 หลัก) → team → gid(2 หลัก) → level → job`
3. **Adaptive GID:** ถ้าการเปิดหลัก GID หลักถัดไปจะทำให้ candidates เหลือน้อยกว่า `min(3, pool.length)` ให้หยุดเปิด GID หลักที่เหลือ แล้วไปเปิดพร้อมกันในฉาก final (ไคลแมกซ์จะได้ยังมีตัวหลอกให้ลุ้น) ส่วน team, level, job เปิดได้เสมอ
4. ให้เก็บ GID ไว้เปิดในฉาก final อย่างน้อย 1 หลักเสมอ
5. ไคลแมกซ์เลือกตามจำนวน candidates ที่เหลือ และใช้ fallback ตาม 12.2
6. ตัวหลอกทุกตัวต้องมาจาก candidates ที่ตรงกับเบาะแสที่เปิดไปแล้ว ภาพบนจอจะได้ไม่ขัดกับ Evidence Board

### 12.4 การควบคุมจังหวะ
- *(แก้ในรอบ 2)* ตั้งแยกได้ทีละฉากและทีละอันดับ (ดูหัวข้อ 25)
- `auto`: ฉากไหลต่อกันเองตามเวลา หลังค้างไว้ `holdAfterMs`
- `space`: จบแต่ละฉากแล้วหยุดรอ host กด ถัดไป (ให้พิธีกรพูดเร้าอารมณ์ได้) โดยมีไอคอน ▶ เล็กๆ กระพริบที่มุมจอ
- กด **S** เพื่อข้ามไปฉาก final ได้ทันที (ปลอดภัยเพราะผลถูกบันทึกไว้แล้ว)
- timeline ต้องเป็นแบบ time-based ที่ยกเลิกได้ (ใช้ AbortController หรือ token) ทุก timer และ rAF ต้องถูก clear เมื่อ unmount หรือเมื่อข้ามฉาก เพื่อไม่ให้เกิดแอนิเมชันซ้อนหรือผลประกาศเบิ้ล และเมื่อสลับแท็บกลับมาก็ต้องไม่พัง

---

## 13. หน้าสรุปผล

- **จบชุด → Hall of Winners:** การ์ดผู้ชนะเรียงตาม rank โดยอันดับ 1 ใหญ่อยู่กลาง ที่เหลือเป็น grid การ์ดทยอยปรากฏ (stagger) พร้อม particle ด้านบนแสดงชื่อชุด ยอดเงินรวม ทองรวม และจำนวนสิ่งของ มีปุ่ม [Export JSON] [Export CSV] [พิมพ์ใบรับรางวัล] [กลับหน้าหลัก] และถ้าเป็นโหมด `ask` จะมี checklist ให้สิทธิ์ลุ้นต่อ
- **จบสุ่มเดี่ยว:** ฉาก Grand final ค้างอยู่บนจอ แล้วปุ่มต่างๆ อยู่ใน host bar ตามหัวข้อ 10
- รายชื่อในหน้าสรุปต้องดึงจาก DB (draw ที่ confirmed ของรอบนั้น) ไม่ใช้ state ใน memory

---

## 14. กรณีพิเศษและการกันพลาดหน้างาน

- **สละสิทธิ์ / ไม่อยู่ในงาน:** host กดได้จากหน้าผลหรือหน้า History จะขึ้น modal ยืนยันพร้อมให้เลือกเหตุผล (ไม่อยู่ในงาน / สละสิทธิ์ / อื่นๆ + ช่องพิมพ์) แล้วเปลี่ยน status เป็น `forfeited` จากนั้นถามว่า "สุ่มใหม่สำหรับรางวัลนี้เลยไหม" ถ้าสุ่มใหม่ record ใหม่จะมี `replacesDrawId` และในโหมดชุด slot นั้นจะเปิดกลับมาเป็น slot ถัดไป
- **จับเวลาเรียกขึ้นเวที:** กด **T** จะมีนาฬิกานับถอยหลังตัวใหญ่ (ค่าเริ่มต้น 30 วินาที) ไว้ใช้ตอนเรียกผู้โชคดี
- **ยกเลิกรอบ:** ต้องยืนยันและใส่เหตุผล รอบจะเป็น `cancelled` draw ในรอบเป็น `voided` และคนเหล่านั้นกลับมามีสิทธิ์ แต่ record ยังอยู่ในประวัติ
- **ห้ามลบ record การสุ่มทีละรายการ** (เพื่อเก็บ audit trail) ลบได้ทั้งงานหรือลบข้อมูลซ้อมเท่านั้น (ดูหัวข้อ 15)
- **Resume หลัง refresh หรือ browser crash:** ตอนเปิดแอปถ้าเจอ draw ที่ `status = 'revealing'` ให้แสดงหน้าจอ "มีผลสุ่มที่ยังไม่ได้ประกาศ" พร้อมปุ่ม [เล่นฉากลุ้นต่อด้วยผลเดิม] [แสดงผลทันที] **ห้ามสุ่มใหม่เด็ดขาด** และถ้ามีรอบชุดค้างอยู่ ให้กลับมาที่ slot ที่ถูกต้อง (derive จาก DB)
- **เปิดหลายแท็บ:** ใช้ `navigator.locks.request('luckydraw-stage', { ifAvailable: true })` แท็บที่ไม่ได้ lock จะขึ้นแถบเตือน "หน้าเวทีเปิดอยู่ในอีกแท็บ — แท็บนี้ดูได้อย่างเดียว" และปิดปุ่มสุ่มทั้งหมด (ถ้าไม่มี Web Locks ให้ fallback ไปใช้ BroadcastChannel)
- **ออกจากหน้าเวทีระหว่างลุ้น:** บล็อกการเปลี่ยนหน้าระหว่าง `drawing/revealing` ได้เฉพาะตอน `ready/revealed`

---

## 15. หน้า History (ละเอียด)

- **แถบสถิติด้านบน:** จำนวนรอบ, ผู้ได้รางวัล (confirmed), สละสิทธิ์, เงินสดรวม, ทองรวม, สิ่งของรวม
- **ตัวกรอง:** งาน (event), โหมด (เดี่ยว/ชุด), สถานะ, ช่วงวันเวลา, ค้นหาชื่อ/GID/ทีม และ toggle "แสดงข้อมูลโหมดซ้อม" (ค่าเริ่มต้นปิด)
- **รายการแบบ timeline จัดกลุ่มตามรอบ:** หัวรอบแสดงเวลา โหมด ชื่อชุด จำนวนรางวัล และสถานะรอบ กดขยายเพื่อดูตาราง rank / รางวัล / ชื่อ / GID / ทีม / ตำแหน่ง / Level / เวลา / สถานะ (badge สี) / สิทธิ์ลุ้นต่อ
- **Action รายคน:** สละสิทธิ์ (พร้อมเหตุผล), เปลี่ยนสิทธิ์ลุ้นต่อ, ดูรายละเอียด audit (eligibleCount, pickedIndex, poolHash, drawnAt, revealedAt) และปุ่ม "ตรวจสอบ" ตามข้อ 9.4
- **Action รายรอบ:** Export JSON/CSV เฉพาะรอบ, พิมพ์ใบรับรางวัล
- **Export:** ทั้งหมด / ตามตัวกรองปัจจุบัน / เลือกได้ว่าจะรวม forfeited และ voided ด้วยหรือไม่ (ค่าเริ่มต้นเอาเฉพาะ confirmed)
- **ล้างข้อมูล:** "ล้างข้อมูลโหมดซ้อม" และ "ล้างประวัติทั้งงาน" ซึ่งต้องพิมพ์คำว่า `ยืนยัน` หรือ `CONFIRM` ก่อน และระบบต้องเสนอให้ดาวน์โหลด backup ก่อนลบทุกครั้ง
- ถ้ามีหลายพันแถวให้ใช้ pagination

---

## 16. Export / Backup / Print

**JSON ผู้ได้รางวัล** ตั้งชื่อไฟล์ว่า `lucky-draw-winners_YYYY-MM-DD_HHmm.json`
```json
{
  "app": "seagate-lucky-draw",
  "exportedAt": "2027-01-10T13:05:00.000Z",
  "event": "Seagate Team Building 2027 · Golden Lucky Draw",
  "scope": "event | round | filtered",
  "totalWinners": 25,
  "totals": { "cash": 50000, "goldSalung": 10, "goldGram": 0, "items": 3 },
  "winners": [
    {
      "Team": "Team Name1", "GID": "123456", "Employee": "John Doe",
      "Job_Name": "Engineer II", "Level": "P2",
      "prize": { "type": "gold", "goldQty": 1, "goldUnit": "salung" },
      "prizeLabelTh": "ทองคำ 1 สลึง", "prizeLabelEn": "Gold 1 salung",
      "mode": "batch", "roundTitle": "ทองรอบใหญ่", "rank": 1,
      "status": "confirmed", "drawnAt": "2027-01-10T12:59:41.120Z"
    }
  ]
}
```
ไฟล์นี้ต้องนำกลับไป import เป็นรายชื่อยกเว้นได้ (ข้อ 7)

**CSV:** UTF-8 พร้อม BOM เพื่อให้ Excel แสดงภาษาไทยถูก escape เครื่องหมาย comma, quote และขึ้นบรรทัดใหม่ให้ถูกต้อง และให้ GID ยังเป็น text ใน Excel ด้วย (เช่นเขียนเป็น `="012345"`) จะได้ไม่เสียเลข 0 นำหน้า

**พิมพ์ใบรับรางวัล:** ใช้ `window.print()` คู่กับ `print.css` (พื้นขาว ตัวดำ) หัวกระดาษมีชื่องาน ชื่อรอบ และวันเวลา ตารางมีคอลัมน์ ลำดับ / รางวัล / ชื่อ / GID / ทีม / **ลายเซ็นผู้รับ** / วันที่รับ

**Backup / Restore ทั้งฐานข้อมูล** (หน้า Settings): export ทุก store เป็นไฟล์ JSON เดียวพร้อม `schemaVersion` ส่วน restore ต้อง validate ก่อนแล้วยืนยันการเขียนทับ ใช้ตอนย้ายเครื่อง ย้าย URL หรือกันข้อมูลหาย

> หมายเหตุใน README: IndexedDB ผูกกับ origin ข้อมูลที่ `localhost:5173`, `localhost:4173` และ URL บน Netlify แยกกันคนละชุด วันงานต้องใช้ URL เดียวกับที่ซ้อมไว้ และควร export backup หลังจบแต่ละรอบ

---

## 17. หน้าจอและการควบคุม

**Routes (HashRouter):**
- `#/` — **Stage** หน้าเวทีหลัก
- `#/setup` — ตั้งค่างาน: ชื่องาน, import roster, import exclusions, เริ่มงานใหม่, เปิด/ปิดโหมดซ้อม
- `#/roster` — ตารางพนักงาน ค้นหาได้ กรองตามทีม/Level มี badge สถานะ (มีสิทธิ์ / ยกเว้น / ได้รางวัลแล้ว / สละสิทธิ์) จำนวนคนต่อทีม และปุ่มยกเว้นรายคน
- `#/history` — ตามหัวข้อ 15
- `#/settings` — EventSettings ทั้งหมด, เสียง, คุณภาพเอฟเฟค, backup/restore
- `#/simulate` — จำลองการสุ่ม อยู่ในเมนูหลัก (ดูหัวข้อ 21) ส่วน `#/dev/simulate` เดิม redirect มาที่นี่

**Stage — สถานะต่างๆ:**
- **Splash ตอนเปิดแอป:** "คลิกหรือกด Enter เพื่อเริ่ม" เพื่อปลดล็อก AudioContext (นโยบาย autoplay ของ browser) และเสนอให้เข้า fullscreen
- **Idle / Attract mode:** โลโก้ (ถ้ามีไฟล์ `public/brand/logo.*`), ชื่องาน, ชื่อพนักงานที่มีสิทธิ์ไหลเป็นสายข้อมูลสีเขียวแบบ data stream, ตัวเลข "ผู้มีสิทธิ์ลุ้น 523 คน" และ preview รางวัลถัดไปถ้าเตรียมรอบไว้แล้ว
- **เตรียมรอบ:** drawer หรือ modal ให้เลือกโหมด (เดี่ยว/ชุด) แล้วตั้งค่ารางวัลตามข้อ 10–11 แล้วกด "พร้อม"
- **Host Bar:** แถบล่างที่ซ่อนอัตโนมัติเมื่อไม่ขยับเมาส์ 3 วินาที และกด H เพื่อซ่อน/แสดงได้ ปุ่มที่มีขึ้นอยู่กับสถานะ: สุ่ม / ถัดไป / ข้าม / หยุดชั่วคราว / สละสิทธิ์ & สุ่มใหม่ / ยกเลิกรอบ / เสียง / TH‑EN / เต็มจอ / เมนู
- มุมจอมี: badge โหมด, จำนวนผู้มีสิทธิ์, badge "โหมดซ้อม" (สีส้ม) และไอคอนเสียง

**Keyboard และ presenter clicker:**

| ปุ่ม | การทำงาน |
|---|---|
| Space / Enter / PageDown / → | สุ่ม / ไปฉากถัดไป / คนถัดไป (ตามสถานะ) |
| S | ข้ามไปผลลัพธ์ |
| P | หยุด/เล่นต่อ (continuous) |
| T | จับเวลาเรียกขึ้นเวที |
| F | เต็มจอ |
| M | ปิด/เปิดเสียง |
| L | สลับภาษา |
| H | ซ่อน/แสดง Host Bar |
| ? | แสดงคีย์ลัดทั้งหมด |
| Esc | ปิด modal (ห้ามยกเลิกผลที่สุ่มไปแล้ว) |

- ข้าม keyboard event ที่ `e.repeat === true` (กดค้างต้องไม่สุ่มรัว) และ debounce คำสั่ง "ถัดไป" 400ms
- ไม่รับคีย์ลัดตอนที่ focus อยู่ใน input, textarea หรือ select

---

## 18. ธีมและเอฟเฟค

**Design tokens (`tokens.css`) — ปรับ hex ให้ตรง brand guideline ได้:**
```css
--bg: #030605;          --bg-elev: #0A120D;     --bg-glass: rgba(10, 24, 16, .55);
--green: #6EBE49;       /* โทนเขียว Seagate */
--green-neon: #39FF88;  --green-dim: #1F4D2B;
--gold: #FFC940;        --gold-deep: #B8860B;   /* ใช้กับรางวัลทอง */
--text: #E8FFF0;        --muted: #7FA08A;       --danger: #FF4D6A;  --warn: #FFA63D;
```

**ฟอนต์ (bundle ผ่าน @fontsource):** Orbitron สำหรับหัวข้อและตัวเลขภาษาอังกฤษ, Kanit สำหรับภาษาไทยและ UI, Share Tech Mono สำหรับ GID และ HUD โดย font stack ต้อง fallback ไป Kanit เสมอเพราะ Orbitron ไม่มีอักษรไทย

**ภาษาภาพ:** ดำลึก + นีออนเขียว + ทองเฉพาะรางวัลทอง ให้ความรู้สึกห้องควบคุมไฮเทคหรือ data center

**เอฟเฟค:**
- พื้นหลัง: canvas particle network (จุดเขียวลอยพร้อมเส้นเชื่อม), พื้นกริดแบบ perspective เคลื่อนที่, เส้นสแกนวิ่งช้าๆ, vignette และ pattern วงจรหรือ hex จางๆ เป็น SVG
- glow ด้วย text-shadow / box-shadow, glitch text ด้วย clip-path, การ์ด glassmorphism ขอบเรืองแสง
- ลำแสงด้วย conic-gradient หมุน, shockwave ring, แสงแฟลช, จอสั่น (สั้นมาก)
- confetti/พลุ palette เขียว‑ทอง‑ขาว และแบบ Grand ให้ใหญ่และนานกว่า
- `FitText` component ย่อขนาดตัวอักษรอัตโนมัติสำหรับชื่อหรือทีมที่ยาว ห้ามตัดคำหรือล้นกรอบ
- ทุกอย่างปรับตาม viewport ด้วย `clamp()` / `vw` / `vh`

**Performance:**
- ใช้ canvas พื้นหลังตัวเดียว, จำกัด devicePixelRatio ไม่เกิน 2, จำกัดจำนวน particle ตาม `effectsQuality`
- แอนิเมชัน CSS ใช้แค่ transform และ opacity, ใช้ `will-change` เท่าที่จำเป็น
- หยุด rAF ของพื้นหลังเมื่อแท็บถูกซ่อน (`visibilitychange`)
- เป้าหมาย ~60fps ที่ 1080p บนโน้ตบุ๊กการ์ดจอออนบอร์ด และโหมด `low` ต้องลื่นแน่นอน

**โลโก้:** ห้ามวาดโลโก้บริษัทขึ้นมาเอง ให้แสดงเฉพาะเมื่อผู้ใช้ใส่ไฟล์ไว้ใน `public/brand/` ถ้าไม่มีไฟล์ให้แสดงชื่องานเป็นตัวอักษรแทน

---

## 19. เสียง (AudioEngine)

- Web Audio API มี master gain พร้อมปรับ volume และ mute ได้ (จำค่าใน localStorage)
- **เสียงสังเคราะห์ที่ต้องมี:**
  - `tick` — blip สั้น 5–10ms ใช้กับรีลและวงล้อ
  - `whoosh` — noise ผ่าน bandpass แล้ว sweep
  - `riser` — saw oscillator ไต่ความถี่ขึ้น + noise ยาว 2–5 วินาที
  - `heartbeat` — sine ต่ำสองจังหวะ (lub‑dub) ปรับ BPM ได้
  - `drumroll` — noise burst ถี่ๆ ที่ค่อยๆ ดังขึ้น
  - `lock` — transient โลหะ (sine สูงสั้นๆ + noise)
  - `flip` — เสียงป้าย split-flap
  - `glitch` — square burst แบบสุ่ม
  - `impact` — sine ดิ่งจาก 120 ลงไป 40Hz + noise
  - `fanfare` — คอร์ดเมเจอร์แบบ arpeggio โทนทองเหลือง + `sparkle` เสียงระฆังสูง
  - `ambient` — pad เบาๆ วนในหน้า idle (ปิดได้)
- **ไฟล์เสียงทดแทน:** ถ้ามี `public/sounds/manifest.json` ที่ map ชื่อเสียงไปยังไฟล์ ให้ preload แล้วใช้ไฟล์นั้นแทน ถ้าโหลดไม่ได้ให้กลับไปใช้เสียงสังเคราะห์
- ต้องเรียก `audioContext.resume()` จาก user gesture แรก (Splash)
- เสียงต้องตรงจังหวะกับภาพ (ผูกกับ timeline ไม่ใช่ setTimeout แยกกัน)

---

## 20. i18n (ไทย / English)

- `src/i18n/th.ts` เป็นต้นแบบ แล้ว `en.ts` ต้องมี type `typeof th` เพื่อให้ compile error ทันทีถ้า key ไม่ครบ
- `useT()` คืน `t(key, params)` ที่รองรับ `{name}`
- **ห้าม hardcode ข้อความในทุก component** รวมถึงข้อความลุ้นบนจอ (เป็น array ให้สุ่ม), error message และ export label
- ปุ่ม TH/EN อยู่ที่ top bar และ Host Bar และกด L บนหน้าเวทีได้ จำค่าไว้ใน localStorage `luckydraw.lang` ค่าเริ่มต้น `th`
- format ตัวเลขด้วย `toLocaleString` ตามภาษา และป้ายรางวัล:
  - เงินสด: "เงินสด 1,000 บาท" / "Cash ฿1,000"
  - ทอง: "ทองคำครึ่งสลึง", "ทองคำ 1 สลึง", "ทองคำ 1 บาท" / "Gold ½ salung", "Gold 1 salung", "Gold 1 baht-weight"
  - สิ่งของ: ใช้ `itemNameEn` ตอนเป็นภาษาอังกฤษถ้ามี ไม่มีก็ใช้ `itemName`

---

## 21. โหมดซ้อม (Rehearsal) และหน้าทดสอบความยุติธรรม

- **โหมดซ้อม:** เปิดจาก Setup แล้วระบบสร้างหรือใช้ event แยกที่ `isRehearsal = true` โดยใช้ roster และ exclusions ชุดเดียวกับงานจริง ทุก draw จะมี `isRehearsal = true` และไม่กระทบสิทธิ์หรือประวัติของงานจริง บนจอมี badge "โหมดซ้อม / REHEARSAL" สีส้มตลอด และตอนปิดโหมดซ้อมต้องยืนยันก่อน
- **`#/simulate`:** รันการสุ่มจำลอง 100,000 ครั้งบน pool ปัจจุบันด้วยฟังก์ชันเดียวกับของจริง แสดง histogram, ค่า min/max/คาดหวัง และ chi-square ช่วยยืนยันกับผู้จัดงานว่าสุ่มยุติธรรม **ห้ามเขียนอะไรลง DB**

---

## 22. Testing (vitest)

ต้องมี test อย่างน้อยดังนี้:
- `rng`: ค่าอยู่ในช่วง, throw เมื่อ input ไม่ถูกต้อง, mock `getRandomValues` ให้คืนค่าที่เกิน limit ก่อนเพื่อพิสูจน์ว่า rejection ทำงาน, distribution ของ n=10 กับ 100,000 ครั้งผ่าน chi-square
- `rosterParser`: BOM, GID เป็นตัวเลข, GID ที่มี 0 นำหน้า, key หลายรูปแบบ, field ขาด, GID ซ้ำ (ชื่อตรงและไม่ตรง), ไม่ใช่ array, array ว่าง
- `exclusionParser`: รับได้ทั้ง 3 รูปแบบ, GID ที่ไม่พบใน roster
- `eligibility`: ตารางสถานการณ์ครบทุก repeatPolicy × status × decision × forfeitedCanWinAgain, ในรอบเดียวกันห้ามซ้ำ, voided กลับมามีสิทธิ์, exclusions
- `roundEngine`: หา slot ถัดไป, resume เมื่อมี `revealing`, สละสิทธิ์แล้ว slot เปิดใหม่, รอบจบ, บล็อกเมื่อ N > eligible
- `revealPlan`: property test บน roster สุ่ม 1,000 ชุด (ใช้ seeded fxRng) ว่าผู้ชนะอยู่ใน candidates ทุกขั้น, ตัวนับไม่เพิ่มขึ้น, prize แรกและ final ท้ายเสมอ, ตัวหลอกตรงกับเบาะแส, fallback ไคลแมกซ์ถูกต้อง, เหลือ GID ให้เปิดตอน final อย่างน้อย 1 หลัก
- `drawService` (ใช้ fake-indexeddb): commit ก่อน reveal, เขียนล้มเหลวต้องไม่ได้ผู้ชนะ, เรียกซ้ำพร้อมกัน 2 ครั้งต้องได้ draw เดียว
- `stage reducer`: event `DRAW` ซ้ำระหว่าง `drawing/revealing` ต้องถูกเพิกเฉย, transition ไม่ถูกต้องต้องไม่เปลี่ยน state
- `export`: โครง JSON, CSV escaping (comma, quote, ขึ้นบรรทัด, ไทย), มี BOM, GID เป็น text, backup → restore ได้ข้อมูลเหมือนเดิม
- ห้ามสุ่มใน `useEffect` (StrictMode ใน dev จะรัน effect สองครั้งแล้วสุ่มเบิ้ล) การสุ่มต้องเกิดจาก event handler ของผู้ใช้เท่านั้น ให้เขียน comment กำกับไว้ในโค้ดด้วย

**ข้อมูลทดสอบ:** สร้าง `public/sample/employees-300.json` (ชื่อปลอม 12 ทีม, Level P1–P6 และ M1–M3, GID 6 หลักไม่ซ้ำ มีบางคนขึ้นต้นด้วย 0, มีชื่อและทีมยาวมากไว้ทดสอบ FitText), `public/sample/employees-with-errors.json` (มีแถวซ้ำ แถวขาด field และ GID เป็นตัวเลข) และ `public/sample/exclusions.json` โดยหน้า Setup มีปุ่ม "โหลดข้อมูลตัวอย่าง" ให้ใช้ทดสอบ

---

## 23. Phases (ทำตามลำดับ และอัปเดต PROGRESS.md ทุก phase)

1. **Scaffold:** Vite react-ts, tsconfig strict, ESLint (รวมกฎห้าม Math.random ใน `core/draw`), โครงโฟลเดอร์, tokens.css, ฟอนต์, i18n skeleton, HashRouter, docs/*
2. **Core logic + tests:** rng, parsers, eligibility, prizePlan, roundEngine, revealPlan, prizeLabel, export, backup ทุกอย่าง pure และ test ผ่านหมด
3. **Persistence:** schema `idb`, repositories, transactions, `storage.persist()`, drawService, Web Locks, ตรวจจับการ resume พร้อม test ด้วย fake-indexeddb
4. **หน้า Setup / Roster / Settings / History:** ใช้งานได้ครบ, import report, exclusions, export, audit verify, ล้างข้อมูลพร้อมยืนยัน
5. **Stage แบบยังไม่มีเอฟเฟค:** state machine, Host Bar, คีย์ลัด, flow เดี่ยวและชุด, ask flow, สละสิทธิ์และสุ่มใหม่, ยกเลิกรอบ, หน้าสรุป, resume (ใช้ฉากลุ้นแบบเรียบง่ายก่อน เพื่อพิสูจน์ว่า logic ถูก)
6. **Reveal Engine เต็มรูปแบบ:** ทุกฉาก, Evidence Board, presets, adaptive GID, fake-out, Grand final, AudioEngine, พื้นหลัง, confetti, คุณภาพเอฟเฟค
7. **Polish:** ตรวจ i18n ครบ, print.css, โหมดซ้อม, หน้า simulate, FitText, ทดสอบที่ 1920×1080 และ 1366×768, เช็ก performance, README (วิธีรัน, deploy Netlify, ข้อควรระวังเรื่อง origin, วิธีเตรียมไฟล์ JSON), รัน QA checklist ข้อ 24 แล้วบันทึกผล
8. **(Optional ทำเมื่อทุกอย่างเสถียรแล้ว):**
   - Presenter mode แยกจอ: หน้า `#/control` บนจอโน้ตบุ๊ก กับ `#/display` บนโปรเจกเตอร์ sync กันด้วย BroadcastChannel ให้หน้า control เป็นผู้สั่งสุ่มแต่เพียงผู้เดียว
   - PWA ด้วย `vite-plugin-pwa` ให้เปิดได้แม้เน็ตหลุดหลังจากโหลดครั้งแรก

---

## 24. QA Checklist (Definition of Done)

- [ ] โหลดตัวอย่าง 300 คนแล้ว Import Report แสดงตัวเลขถูก ไฟล์ error แสดงเหตุผลรายแถวถูก
- [ ] import exclusions แล้วรันหน้า simulate คนที่ถูกยกเว้นต้องได้ 0 ครั้ง
- [ ] โหมดเดี่ยว + `exclude`: สุ่ม 5 ครั้งได้ 5 คนไม่ซ้ำ และจำนวนผู้มีสิทธิ์ลดลงทีละ 1
- [ ] โหมด `ask`: คำถามขึ้นทุกครั้ง, ตอบ "ให้สิทธิ์ต่อ" แล้วจำนวนไม่ลด, ยังไม่ตอบแล้วกดสุ่มไม่ได้, refresh แล้วคำถามกลับมา
- [ ] ชุด 10 คนรางวัลเท่ากันแบบ step และชุด 10 คนแบบ tier แบบ continuous: ไม่มีคนซ้ำในชุด, หน้าสรุปถูก, export ตรงกับ History
- [ ] refresh ระหว่างลุ้นแล้วได้ผู้ชนะคนเดิม ไม่สุ่มใหม่
- [ ] refresh กลางชุดแล้วไปต่อที่ slot ที่ถูกต้อง
- [ ] กด Space ค้างหรือรัวเร็วๆ แล้วเกิดการสุ่มแค่ครั้งเดียว
- [ ] สละสิทธิ์แล้วสุ่มใหม่ได้รางวัลเดิม, History แสดงทั้งสอง record, คนที่สละสิทธิ์ไม่ถูกสุ่มซ้ำ (ตามค่าตั้ง)
- [ ] ยกเลิกรอบแล้วคนในรอบนั้นกลับมามีสิทธิ์
- [ ] N > ผู้มีสิทธิ์ แล้วเริ่มรอบไม่ได้ พร้อมข้อความชัดเจน
- [ ] Evidence Board: ตัวนับลดลงถูกต้องและผู้ชนะตรงกับทุกเบาะแส
- [ ] สลับภาษาแล้ว refresh ภาษายังคงอยู่ และไม่มีข้อความภาษาเดียวหลงอยู่ในหน้าไหนเลย
- [ ] เสียงทำงานหลัง Splash, ปิดเสียงและปรับ volume ได้
- [ ] เปิด 2 แท็บแล้วแท็บที่สองสุ่มไม่ได้
- [ ] ข้อมูลโหมดซ้อมไม่ปรากฏในสิทธิ์และประวัติของงานจริง
- [ ] เปิด CSV ใน Excel แล้วภาษาไทยถูกต้องและ GID ยังมี 0 นำหน้า
- [ ] พิมพ์ใบรับรางวัลออกมาอ่านง่าย มีคอลัมน์ลายเซ็น
- [ ] backup → ล้างข้อมูล → restore ได้ข้อมูลเหมือนเดิมทุกอย่าง
- [ ] ปุ่ม export ถูกปิดเมื่อยังไม่มีผู้ได้รางวัล
- [ ] ชื่อหรือทีมที่ยาวมากไม่ล้นกรอบ, ลื่นที่ 1080p และโหมด low ลื่นบนเครื่องสเปกต่ำ
- [ ] `npm run typecheck && npm run lint && npm test && npm run build` ผ่านทั้งหมด
- [ ] grep แล้วไม่พบ `Math.random` ใน `src/core/draw/`

---

## 25. รอบ 2 — จังหวะแอนิเมชัน (เพิ่มภายหลัง)

- **แอนิเมชันทั้งหมดอิงเวลาจริง** ผ่าน `src/fx/useFrameLoop.ts` เท่านั้น (ESLint ห้ามใช้ `requestAnimationFrame` / `setInterval` ที่อื่น) ความเร็วคิดเป็นสัดส่วนของความสูงจอต่อวินาที
- **ต่อฉาก** (การตั้งค่า → แอนิเมชัน): ความเร็ว 0.25–3×, `auto` หรือ `space`, ค้างก่อนฉากถัดไป 0–5 วินาที และปุ่มดูตัวอย่างที่ไม่เขียน DB
- **ต่ออันดับ** (หน้าเตรียมรอบ): `PacingRule { fromRank, toRank, preset, speedMultiplier, advance }` ต้องครอบคลุมทุกอันดับพอดี ไม่ขาดไม่ซ้อน มีแม่แบบ ไล่ระดับ / เร็วทั้งหมด / จัดเต็มทั้งหมด
- ความเร็วจริง = ความเร็วของฉาก × ตัวคูณของอันดับ (จำกัด 0.25–4×) และเวลาของทุกฉากมาจาก `getStageDurationMs` ใน `src/core/reveal/timing.ts`
- `round.pacing` บันทึกตอนสร้างรอบ การแก้การตั้งค่าระหว่างรอบหรือรีเฟรชไม่มีผลกับรอบนั้น
- ฉากที่เป็น `space` หยุดรอ Space / Enter / PageDown / → แม้อยู่ในโหมดไหลต่อเนื่อง ส่วนปุ่ม S ข้ามไปฉากสุดท้ายได้เสมอ
- ฉาก `final` ตั้งได้เฉพาะความเร็ว คนถัดไปเริ่มเมื่อไรขึ้นกับ `batchFlow`
- เครื่องมือตรวจสอบ: `?debug=1` (FPS, จำนวนลูป, ความเร็วรายชื่อ, reduced motion) และ `?simulateHz=30..240`
