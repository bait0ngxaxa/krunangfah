# การตรวจความสอดคล้องของไฟล์อัปโหลด

`npm run audit:storage` เทียบแถวใน PostgreSQL, ไฟล์ใน `.data/uploads` และงานใน `FileDeletionOutbox` แล้วรายงานสิ่งที่ไม่ตรงกัน คำสั่งนี้**อ่านอย่างเดียว** ไม่มีตัวเลือกให้ซ่อม ลบ หรือสั่งงานลบ ที่มาของความไม่สอดคล้องอยู่ใน[วงจรไฟล์อัปโหลด](UPLOAD_FILE_LIFECYCLE.md)

## สิ่งที่ตรวจและสิ่งที่พิสูจน์ไม่ได้

ตรวจได้

- ไฟล์ของแถวที่ยังใช้งานหายไป ไม่ใช่ไฟล์ปกติ หรือขนาดไม่ตรง
- ไฟล์ที่ไม่มีแถวอ้างอิง และไฟล์ที่ยังอยู่หลังงานลบจบแล้ว
- งานลบที่ค้าง ล้มเหลวซ้ำ หรือมี URL ไม่ถูกต้อง
- งานลบที่ชี้ไปยังไฟล์ซึ่งยังมีแถวใช้งานอยู่

พิสูจน์ไม่ได้

- **เนื้อหาไฟล์ถูกต้องหรือเปิดได้** เพราะอ่านเฉพาะ metadata
- **Cron ทำงานอยู่** คิวว่างอาจแปลว่าไม่มีงานเข้า ให้ตรวจ log ของ cron แยก
- **ไฟล์ที่อาจไม่มีเจ้าของลบได้อย่างปลอดภัย** อายุไฟล์เป็นเพียงสัญญาณ
- **ดิสก์ mount ถูกตัว** ดู[ดิสก์ไม่ได้ mount หรือไฟล์หายจริง](#ดิสก์ไม่ได้-mount-หรือไฟล์หายจริง)
- **สถานะของทั้งสองระบบ ณ เวลาเดียวกัน** ฐานข้อมูลกับดิสก์ถูกอ่านคนละเวลา

## วิธีรัน

บน VPS ให้เข้า root ของ repository ด้วย user เดียวกับ PM2 คำสั่งโหลด `.env` เองและใช้ `DATABASE_URL`

```bash
cd /srv/krunangfah
npm run audit:storage
npm run audit:storage -- --verbose
npm run --silent audit:storage -- --json
npm run audit:storage -- --help
```

ต้องใส่ `--silent` เมื่อใช้ `--json` เพราะ npm พิมพ์ชื่อคำสั่งลง stdout เอง ถ้าต้องการเก็บผล ให้ส่ง stdout ไปนอก `.data/uploads`:

```bash
install -d -m 0700 "$HOME/krunangfah-audit"
npm run --silent audit:storage -- --json --verbose > "$HOME/krunangfah-audit/$(date +%Y%m%d-%H%M).json"
echo "exit code: $?"
```

| ตัวเลือก | ค่าเริ่มต้น | ความหมาย |
| --- | --- | --- |
| `--json` | ปิด | พิมพ์ JSON อย่างเดียวลง stdout |
| `--verbose` | ปิด | เพิ่มตัวอย่างรายการ ถ้าไม่ใส่จะมีเฉพาะจำนวน |
| `--limit` | 50 | จำนวนตัวอย่างต่อประเภท 1–1,000 ไม่มีผลต่อยอดรวม |
| `--grace-hours` | 24 | อายุที่ไฟล์ไม่มีแถวอ้างอิงต้องเกิน จึงถือว่าอาจไม่มีเจ้าของ 1–8,760 |
| `--overdue-hours` | 24 | เวลาที่งานลบเลยกำหนดได้ก่อนเตือน 1–8,760 |

ค่าเริ่มต้นเป็นเกณฑ์ปฏิบัติงาน ไม่ใช่กฎธุรกิจ

### สิทธิ์ที่ต้องใช้

- **ฐานข้อมูล:** `SELECT` บน `worksheet_uploads`, `home_visit_photos`, `home_visits` และ `file_deletion_outbox` ใช้ user ที่อ่านได้อย่างเดียวได้ ถึงใช้ user ของแอป ทุก query ก็อยู่ใน transaction ที่ PostgreSQL ปฏิเสธการเขียน
- **ดิสก์:** สิทธิ์อ่านและเข้า (`r-x`) ที่ `.data/uploads` และโฟลเดอร์ย่อย ไม่ต้องอ่านตัวไฟล์ได้

ค่าใน environment มาก่อน `.env` จึงระบุ user ที่อ่านอย่างเดียวผ่าน `DATABASE_URL` เฉพาะรอบได้ โดยไม่ต้องแก้ `.env`

### Working directory

ตำแหน่งไฟล์คิดจาก directory ที่รัน เหมือนแอปและ cron คำสั่งจะหยุดด้วย exit code 3 ถ้าไม่ใช่ root ของ repository นี้ และไม่รับ path อื่นเป็น argument

`.data`, `.data/uploads` และโฟลเดอร์ย่อยต้องเป็น directory จริง ถ้าเป็น symbolic link คำสั่งจะไม่ตามไปและรายงานว่าตรวจไม่ครบ

## Exit code

| Code | สถานะ | ความหมาย |
| --- | --- | --- |
| 0 | `ok` | ตรวจครบ ไม่มีสิ่งที่ต้องทำ |
| 1 | `warning` | ตรวจครบ มีรายการที่ควรตรวจสอบ |
| 2 | `critical` | ตรวจครบ ยืนยันว่าไฟล์ที่ยังใช้งานหาย ไม่ใช่ไฟล์ปกติ หรือมีงานลบค้างอยู่ |
| 3 | `error` | ตรวจไม่ครบ หรือคำสั่งไม่ถูกต้อง |

ลำดับความสำคัญคือ 3, 2, 1, 0 ถ้าตรวจไม่ครบแต่ยืนยันผลวิกฤตได้แล้ว exit code เป็น 3 ผลนั้นยังอยู่ในรายงาน และ `findingSeverity` เป็น `critical` ไฟล์ใหม่ที่ยังไม่มีแถว และงานลบที่รอตามปกติ ไม่ทำให้เตือน

ถ้าไม่มีไฟล์ `.env` Node.js จะหยุดก่อนถึงคำสั่งนี้ด้วย exit code 9 ให้ถือว่า code อื่นนอกจาก 0, 1, 2 คือตรวจไม่สำเร็จ

## การจัดประเภท

### แถวในฐานข้อมูล

| แถว | งานลบ | ไฟล์ | ผล | ระดับ |
| --- | --- | --- | --- | --- |
| ใบงาน หรือรูปของบันทึกที่ยังไม่ถูกลบ | ไม่มี | มี | ปกติ | - |
| เดียวกัน | ใดก็ได้ | ไม่มี | `missingLiveFile` | วิกฤต |
| เดียวกัน | ใดก็ได้ | เป็น directory หรือ link | `liveReferenceNotRegularFile` | วิกฤต |
| เดียวกัน | ยังไม่จบ | ใดก็ได้ | `liveDeletionConflict` | วิกฤต |
| เดียวกัน | จบแล้ว | ใดก็ได้ | `liveReferenceWithProcessedDeletion` | เตือน |
| เดียวกัน | ใดก็ได้ | ขนาดไม่ตรง `fileSize` | `sizeMismatch` | เตือน |
| เดียวกัน URL ไม่ตรงรูปแบบ | ใดก็ได้ | ไม่ตรวจ | `invalidReference` | เตือน |
| สองตารางใช้ URL เดียวกัน | ใดก็ได้ | ใดก็ได้ | `sharedOwnership` นับตามแถว | เตือน |
| รูปของบันทึกเยี่ยมบ้านที่ลบแล้ว | ยังไม่จบ | ใดก็ได้ | ปกติ | - |
| เดียวกัน | จบแล้ว | ไม่มี | ปกติ | - |
| เดียวกัน | ไม่มี | ไม่มี | `retiredFileMissingWithoutJob` | เตือน |

นักเรียนหรือโรงเรียนที่ปิดใช้งานยังถือว่าแถวใช้งานอยู่ เพราะระบบยังเก็บไฟล์ไว้ `fileSize` เทียบได้ทุกแถว เพราะทุกรุ่นบันทึกขนาดของข้อมูลที่เขียนลงดิสก์จริง

### ไฟล์บนดิสก์

แต่ละไฟล์ได้ผลเดียว โดยใช้กฎแรกที่ตรงจากบนลงล่าง

| เงื่อนไข | ผล | ระดับ |
| --- | --- | --- |
| ไม่ใช่ไฟล์ปกติ หรือชื่อไม่ตรงรูปแบบ | `unexpectedEntry` | เตือน |
| มีแถวที่ยังใช้งาน | ปกติ | - |
| มีงานลบที่ยังไม่จบ | `pendingDeletionFile` | ข้อมูล |
| มีงานลบที่จบแล้ว | `processedDeletionFileRemains` | เตือน |
| มีเฉพาะแถวของบันทึกที่ลบแล้ว | `retiredFileRetained` | ข้อมูล |
| แก้ไขล่าสุดเกินช่วงผ่อนผัน | `orphanCandidate` | เตือน |
| นอกเหนือจากนั้น | `recentUnreferencedFile` | ข้อมูล |

`retiredFileRetained` เกิดจากการลบบันทึกเยี่ยมบ้านโดยผู้ดูแลระบบ ระบบบันทึกการลบนั้นว่ากู้คืนได้และ**ไม่สร้างงานลบ** ต่างจากการลบโดยครู ห้ามลบไฟล์กลุ่มนี้เพราะเห็นว่าไม่มีงานลบ

สิ่งเดียวกันอาจถูกนับสองครั้งเมื่อมองจากสองด้าน เช่น directory ที่อยู่แทนไฟล์เป็นทั้ง `liveReferenceNotRegularFile` และ `unexpectedEntry`

### ช่วงผ่อนผัน

ใช้เวลาแก้ไขไฟล์ (`mtime`) เทียบกับนาฬิกาของเครื่องที่รัน ไฟล์ที่อายุเท่าช่วงผ่อนผันพอดี หรือมีเวลาในอนาคต ยังถือว่าใหม่ จำนวนไฟล์ที่มีเวลาในอนาคตอยู่ใน `futureModifiedFiles`

`mtime` ไม่ใช่หลักฐานว่าไฟล์ถูกสร้างเมื่อใด การกู้จาก `tar` คงเวลาเดิมไว้ ไฟล์ที่เพิ่งกู้จึงดูเก่า ส่วนการคัดลอกบางแบบทำให้ไฟล์เก่าดูใหม่

## คิวลบไฟล์

เวลาทั้งหมดเทียบกับนาฬิกาของ PostgreSQL ที่อ่านครั้งเดียวตอนเริ่ม และอยู่ในรายงานเป็น `databaseTime` เวลาใน JSON เป็น UTC ค่า `TZ` จึงไม่มีผลต่อการจัดประเภท

| ค่า | นิยาม |
| --- | --- |
| `total`, `processed` | ทุกแถว และแถวที่ `processedAt` มีค่า |
| `unfinished` | `processedAt` เป็น null |
| `due`, `scheduled` | ยังไม่จบ และ `nextAttemptAt` มาถึงแล้ว หรือยังไม่ถึง |
| `neverAttempted` | ยังไม่จบ และ `attempts` เป็น 0 |
| `withFailedAttempts` | ยังไม่จบ และ `attempts` มากกว่า 0 |
| `waitingForRetry`, `dueForRetry` | เคยล้มเหลว และกำลังรอเวลา หรือถึงเวลาแล้ว |
| `withLastError`, `errorCategories` | ยังไม่จบและมี `lastError` แยกตามรหัส เช่น `EACCES` ไม่แสดงข้อความเดิม |
| `overdue` | เลย `nextAttemptAt` เกิน `--overdue-hours` |
| `repeatedFailures` | ยังไม่จบ และล้มเหลวอย่างน้อย 8 ครั้ง |
| `invalidTargets` | ยังไม่จบ และ URL ไม่ตรงรูปแบบ |
| `highestAttempts` | `attempts` สูงสุดของงานที่ยังไม่จบ |
| `oldestUnfinishedAgeSeconds` | อายุจาก `createdAt` ของงานที่ยังไม่จบ |
| `oldestDueDelaySeconds` | เวลาที่เลย `nextAttemptAt` นานที่สุด |

Worker รอ 2, 4, 8, ... นาทีหลังล้มเหลวแต่ละครั้ง สูงสุด 24 ชั่วโมง การล้มเหลวครั้งที่ 8 จึงเกิดหลังครั้งแรกกว่า 4 ชั่วโมง ซึ่งเกินปัญหาชั่วคราวทั่วไป งานที่รอ backoff ตามปกติไม่นับว่าเกินกำหนด แม้สร้างไว้นานแล้ว ระบบไม่มีสถานะล้มเหลวถาวร งานจะถูกลองซ้ำไปเรื่อย ๆ

`total` กับ `unfinished` อ่านคนละ transaction จึงต่างกันได้เล็กน้อยถ้า cron ทำงานระหว่างตรวจ

## เมื่อแอปและ cron ทำงานอยู่

รันได้โดยไม่ต้องหยุดระบบ คำสั่งไม่ใช้ row lock, Redis หรือ lock ของ cron และไม่เปิด transaction ค้างระหว่างอ่านดิสก์

- ทุกชุดตรวจไฟล์ก่อน แล้วจึงอ่านเจ้าของและงานลบจาก snapshot เดียว การอัปโหลดเขียนไฟล์ก่อนแถว และการลบเอาแถวออกก่อนไฟล์ แถวที่ยังอยู่หลังเห็นว่าไฟล์หายจึงไม่ใช่จังหวะปกติ
- สิ่งที่ผิดปกติถูกตรวจซ้ำอีกครั้ง รายงานเฉพาะผลที่เห็นตรงกันทั้งสองครั้ง ที่เหลือนับใน `transientObservations`

ผลยังไม่ใช่ภาพ ณ เวลาเดียวของทั้งสองระบบ ก่อนแก้ไขข้อมูลด้วยมือ ให้ตรวจซ้ำหรือใช้ maintenance window

## สิ่งที่ผู้ดูแลควรทำ

| ผล | ขั้นตอน | ห้าม |
| --- | --- | --- |
| `missingLiveFile` | ตรวจ mount และ directory, รันซ้ำ, ยืนยันแถว, หาไฟล์ใน backup, แยกงานกู้คืน | ลบแถวเพื่อให้ผลเป็นปกติ |
| `liveDeletionConflict` | หยุด cron cleanup ชั่วคราวโดยผู้มีอำนาจ, ยืนยันแถวและงาน, หาสาเหตุก่อนเปิด cron | ปล่อยให้ cron ทำงานต่อระหว่างตรวจ |
| `orphanCandidate` | รันซ้ำอีกวัน, ตรวจแถวและงานลบ, ตรวจ backup | ลบจากรายงานเพียงครั้งเดียว |
| `processedDeletionFileRemains` | รันซ้ำ, ตรวจว่ามีการกู้ไฟล์จาก backup หรือไม่ | สร้างงานลบใหม่โดยไม่ทราบที่มา |
| `retiredFileRetained` | ไม่ต้องทำอะไร | ลบไฟล์ |
| `retiredFileMissingWithoutJob` | หาไฟล์ใน backup ถ้าต้องกู้คืนบันทึก | - |
| `overdueDeletionJob` | ตรวจ crontab, `flock` และ log ของ worker | รัน worker หลายตัวพร้อมกัน |
| `repeatedlyFailingDeletionJob` | ดูรหัสใน `errorCategories`, ตรวจเจ้าของและสิทธิ์ของไฟล์ | แก้ `attempts` เพื่อซ่อนปัญหา |
| `invalidCleanupTarget`, `invalidReference` | ใช้ record ID หาแถวและเส้นทางที่สร้าง | ต่อ URL เป็น path เอง |
| `unexpectedEntry` | หาว่าใครวางไฟล์ไว้ | ลบก่อนทราบเจ้าของ |
| exit code 3 | แก้ตาม `failures` แล้วรันใหม่ | ถือว่าส่วนที่ไม่มีผลคือปกติ |

### ดิสก์ไม่ได้ mount หรือไฟล์หายจริง

| อาการ | ความหมายที่เป็นไปได้ |
| --- | --- |
| Exit code 3, `storage:.data` หรือ `storage:uploads` เป็น `is-missing` | Directory ผิดหรือดิสก์ไม่ได้ mount ยังไม่มีการสรุปว่าไฟล์หาย |
| Exit code 3, `MISSING_WITH_REFERENCES` | มีแถวแต่ไม่มีโฟลเดอร์ของประเภทนั้น |
| Exit code 3, `CHANGED_DURING_AUDIT` | มีการ mount หรือเปลี่ยนโฟลเดอร์ระหว่างตรวจ |
| Exit code 2, `suspectedMountProblem` เป็น `true` | โฟลเดอร์ว่างและไฟล์ที่ยังใช้งานหายทั้งหมด มักเป็น mount point เปล่า |
| Exit code 2 และยังมีไฟล์อื่นอยู่ | น่าจะหายเฉพาะไฟล์ |

ตรวจต่อด้วย `findmnt -T .data/uploads`, `ls -la .data/uploads` และ `df -h .data/uploads` คำสั่งนี้รู้เพียงว่าโฟลเดอร์มีอะไร ไม่รู้ว่าควร mount ดิสก์ตัวใด ถ้า mount ดิสก์ผิดตัวที่มีไฟล์อื่นอยู่ ผลจะดูเหมือนไฟล์หายจริง

### ตรวจไฟล์ที่หาย

1. ใช้ `--verbose` เพื่อดูชื่อไฟล์และ record ID
2. ยืนยันว่าแถวยังอยู่ โดยแทน `RECORD_ID`:

   ```sql
   SELECT id, "fileUrl", "fileSize", "uploadedAt" FROM worksheet_uploads WHERE id = 'RECORD_ID';
   SELECT p.id, p."fileUrl", v."deletedAt" FROM home_visit_photos p
   JOIN home_visits v ON v.id = p."homeVisitId" WHERE p.id = 'RECORD_ID';
   ```

3. ค้นหาไฟล์ใน backup ชุดก่อนและหลัง `uploadedAt`:

   ```bash
   tar -tzvf /srv/backups/krunangfah/BACKUP/uploads.tgz | grep 'FILE_NAME'
   ```

4. ถ้าพบ ให้เปิดงานกู้คืนแยกและเทียบขนาดกับ `fileSize`

### ตรวจไฟล์ที่อาจไม่มีเจ้าของ

1. รันซ้ำหลังผ่านไปอย่างน้อยหนึ่งวัน
2. ค้นหาชื่อไฟล์ในสามตาราง:

   ```sql
   SELECT 'worksheet' AS source, id FROM worksheet_uploads WHERE "fileUrl" LIKE '%/FILE_NAME'
   UNION ALL SELECT 'photo', id FROM home_visit_photos WHERE "fileUrl" LIKE '%/FILE_NAME'
   UNION ALL SELECT 'job', id FROM file_deletion_outbox WHERE "fileUrl" LIKE '%/FILE_NAME';
   ```

3. หา log `Upload is unconfirmed and its file may be unused` ที่มีไฟล์นี้
4. ถ้าฐานข้อมูลเพิ่งถูกกู้จาก backup ไฟล์นี้อาจเป็นของแถวที่หายไปกับการกู้ ให้ตรวจ backup ที่ใหม่กว่าก่อน
5. การลบเป็นการตัดสินใจของผู้มีอำนาจ และต้องมี backup ที่ทดสอบแล้ว

### ตรวจงานลบที่ขัดแย้งกับแถว

ถ้าปล่อยไว้ รอบถัดไปของ cron อาจลบไฟล์ที่ยังใช้งาน

1. ให้ผู้มีอำนาจ comment บรรทัด cleanup ใน `crontab -e` ของ user เดียวกับ PM2
2. สำรองไฟล์นั้นไว้นอก `.data`
3. ใช้ record ID หา `fileUrl` แล้วดูงานใน `file_deletion_outbox`
4. หาว่าเส้นทางใดสร้างงานโดยไม่ลบแถว และแก้เป็นงานแยก
5. เปิด cron เมื่อรันซ้ำแล้วไม่พบความขัดแย้ง

### ตรวจคิวที่ค้าง

```bash
crontab -l | grep file-deletion-outbox
journalctl -t krunangfah-file-cleanup --since "1 day ago"
```

- **มีงานเกินกำหนดแต่ไม่มี log:** cron ไม่ได้ติดตั้ง หรือ path ใน template ผิด
- **ไม่มี log รอบใหม่แต่มี process ค้าง:** รอบก่อนยังถือ `flock` อยู่ ดูด้วย `pgrep -af process-file-deletion-outbox`
- **`EACCES` หรือ `EPERM`:** เจ้าของหรือสิทธิ์ของโฟลเดอร์ไม่ตรงกับ user ของ cron
- **`scheduled` สูงแต่ `overdue` เป็น 0:** งานรอ backoff ตามปกติ

### เทียบกับ backup

ใช้ฐานข้อมูลและไฟล์จาก [backup ชุดเดียวกัน](../deployment.md#backup)เท่านั้น ถ้า backup คนละเวลา ไฟล์ที่อัปโหลดระหว่างนั้นจะดูเหมือนหายหรือไม่มีเจ้าของ เมื่อทดสอบ restore ใน environment แยก ให้รันคำสั่งนี้ที่นั่นเพื่อยืนยันว่าสองส่วนตรงกัน

## ความถี่ที่แนะนำ

รันด้วยมือสัปดาห์ละครั้งในช่วงผู้ใช้น้อย และทุกครั้งหลังกู้ backup ย้ายดิสก์ หรือเครื่องดับกะทันหัน ถ้าต้องการต่อกับระบบ monitoring ภายหลัง ให้ใช้ exit code และ field `status` ส่วน repository นี้ไม่ได้ติดตั้ง cron หรือการแจ้งเตือนให้

## ตัวอย่างผล

ข้อมูลสังเคราะห์

```text
ตรวจความสอดคล้องของไฟล์อัปโหลด (อ่านอย่างเดียว ไม่มีการแก้ไขหรือลบ)
เริ่ม 2026-12-25T07:52:29.776Z | เสร็จ 2026-12-25T07:52:29.876Z | ใช้เวลา 0.1 วินาที
ช่วงผ่อนผัน 24 ชั่วโมง | งานลบเกินกำหนดเมื่อเลยเวลา 24 ชั่วโมง

[home-visits] ตรวจได้
  แถวที่ยังใช้งาน 0 | แถวของบันทึกที่ลบแล้ว 0
  ไฟล์ 0 จาก 0 รายการ | ขนาดเชิงตรรกะ 0 bytes
  อาจไม่มีเจ้าของ 0 bytes | รองานลบ 0 bytes
  ตรวจไฟล์ไม่ได้ 0 แถว, 0 รายการ | เปลี่ยนระหว่างตรวจ 0
[worksheets] ตรวจได้
  แถวที่ยังใช้งาน 2 | แถวของบันทึกที่ลบแล้ว 0
  ไฟล์ 3 จาก 3 รายการ | ขนาดเชิงตรรกะ 12 bytes
  อาจไม่มีเจ้าของ 0 bytes | รองานลบ 4 bytes
  ตรวจไฟล์ไม่ได้ 0 แถว, 0 รายการ | เปลี่ยนระหว่างตรวจ 0

คิวลบไฟล์ (FileDeletionOutbox)
  ทั้งหมด 2 | จบแล้ว 0 | ยังไม่จบ 2
  ถึงเวลาแล้ว 1 (เป็นการลองซ้ำ 0) | รอเวลา 1 (เป็นการลองซ้ำ 1)
  ยังไม่เคยลอง 1 | เคยล้มเหลว 1 | มี error 1 (EACCES=1)
  เกินกำหนด 0 | ล้มเหลวซ้ำ 0 | จำนวนครั้งสูงสุด 3
  งานเก่าสุดอายุ 0.0 ชั่วโมง | เลยเวลานานสุด 0.0 ชั่วโมง

ผลที่พบ
  [วิกฤต] ไฟล์ที่ยังใช้งานมีงานลบค้างอยู่: 1
      - worksheets/324827e6-a8f4-4dd4-858b-c4a3231c431f.png | worksheet:cmy2p0d8x000dvqqg5ff8lwov
  [ข้อมูล] ไฟล์ที่รองานลบตามปกติ: 1
      - worksheets/e31346eb-2ef7-4cd3-afe4-a17aea937ea2.png

สรุป: วิกฤต (CRITICAL)
```

## JSON

`schemaVersion` เป็น 1 จะเพิ่มเลขเมื่อ field เดิมเปลี่ยนความหมายหรือถูกเอาออก การเพิ่ม field ไม่เปลี่ยนเลข

| Field | ความหมาย |
| --- | --- |
| `status` | `ok`, `warning`, `critical`, `error` ตรงกับ exit code |
| `findingSeverity` | ระดับสูงสุดของผลที่ยืนยันแล้ว แม้ตรวจไม่ครบ |
| `complete`, `failures` | ตรวจครบหรือไม่ และขั้นตอนที่ล้มเหลวพร้อมรหัส |
| `summary` | ยอดรวมทุกประเภท |
| `categories` | ยอดแยกตาม `home-visits` และ `worksheets` |
| `outbox` | ค่าของคิวลบ เป็น `null` ถ้าอ่านไม่ได้ |
| `findings` | ทุกประเภทเรียงคงที่ มี `severity`, `total`, `omitted` และ `samples` เรียงตามชื่อไฟล์ |
| `findingsReturned`, `findingsOmitted`, `truncated` | จำนวนตัวอย่างที่แสดงและไม่ได้แสดง ถ้าไม่ใช้ `--verbose` ทุกตัวอย่างนับเป็นไม่ได้แสดง |

จำนวนและขนาดเป็นตัวเลข เวลาเป็น ISO 8601 `logicalBytes` คือผลรวมขนาดไฟล์ ไม่ใช่พื้นที่ดิสก์ที่ใช้จริง ซึ่งดูได้จาก `du` ถ้า argument ไม่ถูกต้องจะไม่มีอะไรบน stdout

ตัวอย่างย่อ:

```json
{
  "schemaVersion": 1,
  "startedAt": "2026-12-25T07:52:30.246Z",
  "finishedAt": "2026-12-25T07:52:30.346Z",
  "durationMs": 100,
  "databaseTime": "2026-12-25T07:52:30.278Z",
  "status": "critical",
  "findingSeverity": "critical",
  "complete": true,
  "configuration": {
    "verbose": true,
    "sampleLimit": 50,
    "graceHours": 24,
    "overdueHours": 24
  },
  "summary": {
    "liveReferences": 2,
    "physicalFiles": 3,
    "logicalBytes": 12,
    "missingFiles": 0,
    "orphanCandidates": 0,
    "pendingDeletionFiles": 1,
    "liveDeletionConflicts": 1,
    "inconclusive": 0
  },
  "categories": {
    "worksheets": {
      "directory": "available",
      "liveReferences": 2,
      "physicalFiles": 3,
      "suspectedMountProblem": false
    }
  },
  "outbox": {
    "total": 2,
    "unfinished": 2,
    "due": 1,
    "scheduled": 1,
    "overdue": 0,
    "errorCategories": {
      "EACCES": 1
    }
  },
  "findings": {
    "liveDeletionConflict": {
      "severity": "critical",
      "total": 1,
      "omitted": 0,
      "samples": [
        {
          "file": "worksheets/324827e6-a8f4-4dd4-858b-c4a3231c431f.png",
          "recordType": "worksheet",
          "recordId": "cmy2p0d8x000dvqqg5ff8lwov",
          "detail": null
        }
      ]
    }
  },
  "failures": [],
  "findingsReturned": 2,
  "findingsOmitted": 0,
  "truncated": false
}
```

## ความเป็นส่วนตัว

คำสั่งอ่านเฉพาะ ID, URL ของไฟล์, ขนาด, สถานะการลบของบันทึกเยี่ยมบ้าน และข้อมูลของงานลบ ไม่อ่านชื่อไฟล์เดิมที่ผู้ใช้ตั้ง ข้อมูลนักเรียน หรือเนื้อหาไฟล์ รายงานไม่มี absolute path, ข้อความ error เดิม หรือที่อยู่ฐานข้อมูล

`--verbose` แสดงชื่อที่ server สร้างกับ record ID ชื่อแบบอื่นอาจมีชื่อบุคคล จึงแสดงเป็น `[unrecognized:...]` ซึ่งเป็นส่วนต้นของ SHA-256 หาไฟล์จริงบนเครื่องได้โดยเทียบ hash:

```bash
cd .data/uploads/worksheets && for f in * .[!.]*; do printf '%s  %s\n' "$(printf %s "$f" | sha256sum | cut -c1-12)" "$f"; done
```

ถึงอย่างนั้นรายงานแบบ `--verbose` ก็ควรเก็บในที่ที่เฉพาะผู้ดูแลเข้าถึงได้

## ประสิทธิภาพ

อ่านครั้งละ 500 แถวหรือ 500 รายการ และตรวจ metadata พร้อมกันไม่เกิน 16 รายการ หน่วยความจำจึงขึ้นกับขนาดชุดและจำนวนตัวอย่าง ไม่ขึ้นกับจำนวนไฟล์ทั้งหมด แต่ละชุดใช้ transaction สั้น ๆ 1–2 ครั้ง และเพิ่มอีก 1 ครั้งเมื่อมีสิ่งที่ต้องตรวจซ้ำ การค้นหาใช้ unique index ของ `fileUrl` ที่มีอยู่แล้ว

ผลวัดกับฐานข้อมูลทดสอบใน WSL บนเครื่องพัฒนา Windows ใช้ดูแนวโน้มเท่านั้น ไม่ใช่ค่าที่คาดหวังบน VPS

| แถวและไฟล์ | ดิสก์ | เวลา | SQL statements | Heap ที่เพิ่ม |
| --- | --- | --- | --- | --- |
| 10,000 | ไฟล์จริง | 6.9 วินาที | 406 | 29 MiB |
| 20,000 | จำลอง | 13.6 วินาที | 786 | 31 MiB |
| 200,000 | จำลอง | 134 วินาที | 7,634 | 75 MiB |

เวลาเพิ่มตามจำนวนรายการแบบเส้นตรง จำนวน statement รวมคำสั่งเปิดและปิด transaction แล้ว
