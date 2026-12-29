# Phase 5I — แผนย้ายข้อมูล Kyla Notion Web

## Phase 5C-2 — สถานะล่าสุดและการหยุดก่อนเขียน

พบ Year และ Theme แบบ Select และ Tags แบบ Multi-select แล้ว ไม่ต้องสร้าง schema อีก
คำสั่งเดิมของ Phase 5I ด้านล่างเป็นประวัติเท่านั้น ห้ามใช้กับรอบนี้ เนื่องจากอาศัย journal
การสร้าง schema ของเครื่องมือเดิมและสแกนทั้งชุด

ใช้ Node 24 เรียก `node scripts/pilot-taxonomy.mjs dry-run` เพื่ออ่าน schema และ
หน้าเดียวที่ summary.pilot ระบุใน private-phase5/phase5i/plan.json ใช้ snapshot
ที่บันทึกไว้ด้วยโหมด `snapshot` ได้ แต่ชื่อที่ไม่มี ID จะไม่ถูกนำไปสร้างคำขอเขียน
ทั้งสองโหมดตรวจ digest, Page ID, ชื่อ, แท็ก ตามลำดับและช่องปลายทางว่าง
ผลตรวจเก็บเฉพาะใน private-phase5/phase5i/ และไม่มีการเรียก PATCH

ผลล่าสุดมีตัวเลือกปลายทาง 0 รายการทั้งสามช่อง จึงขาด ID สำหรับ 1 ปี 1 ธีม 8 แท็ก
หยุดที่ exit 2 โดยไม่มี payload สำหรับเขียน การส่งชื่ออาจเพิ่มตัวเลือกใน schema
ต้องให้เจ้าของตัดสินใจก่อน ส่วน exit 1 หมายถึงคำขอผิดพลาดหรือข้อมูลไม่ตรง
ห้ามตีความ exit 0 เป็นการอนุมัติ ค่าแท็กซ้ำจะคงอยู่ในข้อเสนอและถูกบล็อกเมื่อ
ไม่สามารถรับประกันจำนวนซ้ำใน Multi-select ได้

หากภายหลังได้รับอนุมัติและมีการเขียน ให้เก็บหลักฐานก่อนเขียนและ journal รายหน้า
ใช้ `node scripts/pilot-taxonomy.mjs recover` เพื่อตรวจอ่านเท่านั้น หากว่างอยู่ไม่ต้อง
ย้อนกลับ หากตรงกับค่าที่เสนอครบทุกตำแหน่ง ให้ตรวจหลักฐานว่าเป็นการเขียนของรอบนี้
ก่อนขออนุมัติล้างเฉพาะ Year, Theme และ Tags ตาม rollback ที่เสนอ
เมื่อข้อมูลบางส่วนต่างไป ให้หยุดตรวจด้วยคน ห้ามเขียนทับหรือแก้ แท็ก เดิม

## ผลตรวจและขอบเขต

ตรวจแบบอ่านอย่างเดียว 29 ธ.ค. 2026 เวลา 10:26 UTC ด้วย SDK ของโปรเจกต์และ Notion-Version 2025-09-03 ตรวจ parent database และ data source จาก environment เดิม อ่านครบ 11 ชุด 1,019 หน้า ข้อมูลในฟิลด์ที่ audit และ schema ตรงกับ Phase 5E ทุกแถว ยังไม่มี Year, Theme, Tags ใน schema จริง ไม่มีการตรวจ Preview ซ้ำตามคำขอ

| กลุ่ม | หน้า | ค่าเดิม | Year ใหม่ | Theme ใหม่ | Tags ใหม่ | เก็บเฉพาะใน แท็ก |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| COPY | 932 | 6,094 | 932 | 932 | 4,230 | 0 |
| HOLD | 87 | 3 | 0 | 0 | 0 | 3 |
| รวม | 1,019 | 6,097 | 932 | 932 | 4,230 | 3 |

คง แท็ก ทั้ง 6,097 ค่าในทุกกรณี ตารางแสดงค่าที่คัดลอกเพิ่มโดยไม่บวกซ้ำในยอดเดิม ช่องแรกเป็นปีแคมเปญ ช่องสองเป็นธีมประจำสัปดาห์ ที่เหลือเป็นแท็กตามลำดับ ไม่อ้างวันที่เผยแพร่ ชื่อ หรือ Intro ทั้ง 85 หน้าที่ว่างและ 2 หน้าที่ช่องแรกผิดรูปแบบจะไม่ได้รับ page PATCH เลย ไม่มีการสลับหรือเติมค่า

## หลักฐานส่วนตัว

เก็บใน private-phase5/phase5i/ ที่ Git ignore พร้อมเก็บ private-phase5/phase5e/preview.json ไว้เป็นฐานเปรียบเทียบ

- current.json เก็บข้อมูลก่อนย้ายที่เกี่ยวข้องกับ taxonomy และตัวเลือกเดิม ไม่ใช่ backup ของเนื้อหาทั้งหน้า
- plan.json เก็บสรุป digest, schemaPatch, pilot และ payload ที่จะใช้จริงแยกตาม Page ID
- comparison.json เก็บทุกหน้าและผลจำลองก่อนและหลัง ค่า null ของช่องปลายทางก่อนย้ายหมายถึงยังไม่มี property หลังสร้างช่องแล้ว Select ว่างเป็น null และ Multi-select ว่างเป็น [] ค่า แท็ก เดิมคงอยู่
- manual-review.json และ manual-review.csv เก็บ 87 หน้าพร้อมเหตุผล ดู Page ID แม้ชื่อหน้าว่าง
- เก็บสำเนาไฟล์ข้างต้นและ journal นอก Git ในพื้นที่ควบคุมสิทธิ์ ห้ามเผยแพร่เป็น static assets

## API และความเสี่ยง

[Update a data source](https://developers.notion.com/reference/update-a-data-source) ใช้ PATCH /v1/data_sources/{data_source_id} เพื่อเพิ่ม Year และ Theme แบบ select และ Tags แบบ multi_select พร้อม options ว่าง การแก้ schema ส่งผลทุกหน้า ต้องยืนยันสิทธิ์ Update content และสิทธิ์เข้าถึงก่อนทำจริง การอ่านผ่านไม่ได้ยืนยันสิทธิ์เขียน

[Update data source properties](https://developers.notion.com/reference/update-data-source-properties) จำกัดการส่ง options ใน schema request ที่ 1,000 รายการต่อ property และการส่งรายการใหม่อาจเอาตัวเลือกที่ไม่ได้ระบุออก ห้ามแทนที่รายการเดิมหรือส่ง Tags ทั้ง 1,798 ชื่อในครั้งเดียว

[Update page](https://developers.notion.com/reference/patch-page) และ [Page property values](https://developers.notion.com/reference/page-property-values) รองรับ PATCH /v1/pages/{page_id} ระบุเฉพาะสามช่องโดยใช้ name และส่ง Tags ครบทั้ง array ชื่อใหม่เพิ่ม option ได้เมื่อมีสิทธิ์เขียน parent จึงวางแผนให้เพิ่มตามค่าของแต่ละหน้า มี 3 ปี 67 ธีม 1,798 แท็ก ไม่พบชื่อมี comma หรือชื่อชนกันหลังตัดช่องว่างและเทียบตัวพิมพ์ในแต่ละช่อง

Notion แนะนำให้จำกัดขนาด schema ไว้ที่ 50 KB ตัวเลือก Tags เฉพาะชื่อใน JSON แบบย่อก็มี 47,665 bytes และ แท็ก เดิมมี 1,884 options ตัวเลขนี้ไม่ใช่วิธีวัดภายในของ Notion การเพิ่มผ่านหน้าไม่รับประกันว่าจะผ่านข้อจำกัดรวม ต้องตรวจขนาดและผลตอบกลับจริงภายใต้การอนุมัติ หาก validation_error ให้หยุด ห้ามลบ options เดิมเพื่อแก้ปัญหา

[Request limits](https://developers.notion.com/reference/request-limits) กำหนดให้รอ Retry-After เมื่อได้ 429 เครื่องมือเว้น 400 ms ระหว่างคำขอ ปิด SDK retry เพื่อไม่ส่ง PATCH ซ้ำเมื่อผลไม่แน่ชัด หยุดที่ข้อผิดพลาดแรก ตรวจ journal ก่อนดำเนินการต่อ

## คำสั่งจาก root ของโปรเจกต์ (Node 24)

รันแบบออฟไลน์ด้วย snapshot ปัจจุบันได้โดยไม่ใช้ token

```bash
node scripts/migrate-taxonomy.mjs dry-run
```

ก่อนใช้คำสั่งด้านล่าง ต้องได้รับอนุมัติแยกตามขั้นจากเจ้าของ และมี NOTION_TOKEN กับ NOTION_DATA_SOURCE_ID ของโปรเจกต์ใน environment ตั้ง D เป็นค่า digest เต็มที่เจ้าของตรวจและอนุมัติจาก plan.json อย่าดึง digest ใหม่อัตโนมัติ บล็อกคำสั่งที่ไม่มี digest หรือ KYLA_APPROVAL ตรงขั้น การตั้งตัวแปรเองไม่ถือเป็นคำอนุมัติ

```bash
D='<approved-plan-digest>'
```

1. ขออนุมัติ schema แยกก่อน เครื่องมือจะตรวจ target ชนกันและตรวจรายการทั้งชุด ก่อนสร้างสามช่องว่าง บันทึก IDs ใหม่ใน journal หากมีช่องอยู่แล้วหรือข้อมูลเปลี่ยน ให้หยุดและวางแผนใหม่ ไม่ใช้ช่องที่ไม่ทราบที่มา

```bash
KYLA_APPROVAL="schema-$D" node scripts/migrate-taxonomy.mjs schema "$D"
```

2. ตรวจ schema จริงและผลกระทบต่อ views แล้วขออนุมัติ pilot หนึ่งหน้าตาม summary.pilot ที่มีแท็กตัวเลข ตรวจลำดับและการแสดงผลจริงหลังอ่านกลับ

```bash
KYLA_APPROVAL="pilot-$D" node scripts/migrate-taxonomy.mjs pilot "$D"
```

3. เมื่อ pilot ผ่านและเจ้าของอนุมัติอีกครั้ง ให้คัดลอกอีก 931 หน้า ยืนยันผลครบด้วย verify ซึ่งอ่านอย่างเดียว

```bash
KYLA_APPROVAL="apply-$D" node scripts/migrate-taxonomy.mjs apply "$D"
node scripts/migrate-taxonomy.mjs verify "$D"
```

หยุดแก้ไขข้อมูลพร้อมกันและใช้เครื่องเดียวตลอดงาน lock มีผลเฉพาะเครื่อง GET แล้ว PATCH ไม่ใช่ธุรกรรมเดียวกัน ก่อนแต่ละรอบตรวจทั้งชุด และตรวจทีละหน้าก่อนกับหลังเขียน เปรียบเทียบ Title, Page ID, parent, ลำดับ แท็ก และค่าปลายทาง หยุดหากไม่ตรงหรือ Notion เปลี่ยนลำดับ ไม่เปลี่ยน Publishing Guard หรือ Status ระวัง Last edited time และ automations ที่อาจทำงานเมื่อมีการแก้ไขหน้า

## Rollback และการกู้คืน

1. หยุดงาน สำรองไฟล์ <digest>.jsonl และแผนที่ใช้ ตรวจว่าไม่มี process อื่นกำลังทำงาน ห้ามลบ lock ของงานที่ยังทำอยู่ ห้ามเปลี่ยน snapshot หรือ digest ระหว่างรอบ
2. หากมี intent หน้าเดียวที่ไม่มี verified ให้ตรวจ page กับ journal ด้วยคนก่อน หากอนุมัติให้ปรับ journal ใช้คำสั่งด้านล่าง อ่าน Notion อย่างเดียวและบันทึกสถานะในเครื่องเฉพาะเมื่อค่าตรงก่อนหรือหลังครบทุกช่อง หาก schema สร้างไม่ครบ ลำดับเปลี่ยน หรือข้อมูลก้ำกึ่ง ให้หยุดตรวจแยกรายหน้า ห้ามเขียนทับ

```bash
KYLA_APPROVAL="reconcile-$D" node scripts/migrate-taxonomy.mjs reconcile "$D"
```

3. หลังอนุมัติ rollback แยกต่างหาก คำสั่งนี้ตรวจทั้งชุดและล้างเฉพาะสามค่าของหน้าที่ journal ยืนยันว่าคัดลอกแล้วและค่าปัจจุบันยังตรงกับแผน ตรวจอ่านกลับทุกหน้า หยุดเมื่อมี drift

```bash
KYLA_APPROVAL="rollback-$D" node scripts/migrate-taxonomy.mjs rollback "$D"
```

4. ตรวจว่าเว็บกลับมาใช้ fallback จาก แท็ก และทุกหน้ามีค่าเดิมครบ การ rollback นี้คง properties และ option definitions ใหม่ไว้ ไม่คืน metadata หรือผลของ automations การลบ schema ไม่อยู่ในขอบเขต

## ผลทดสอบ

ตรวจ runtime เทียบก่อนและหลังจำลองครบ 1,019 หน้า ตรวจค่าสามช่องโดยไม่มี fallback ครบ 932 หน้า และตัวกรองร่วมสำหรับ 4,230 Tags การทดสอบเฉพาะ migration และ compatibility ผ่าน 6/6 รวมการจำลอง schema ใหม่ใน API โดยตั้งค่าต่างจากช่องเดิมเพื่อพิสูจน์ลำดับความสำคัญของข้อมูลใหม่ การซ้อมแยกด้วย SDK จำลองและปิด network ตรวจ pilot, apply, verify และ rollback กลับเหลือ 0 หน้าที่มีค่าคัดลอก ไม่มีการเขียน Notion จริง

เว็บไซต์แสดง Theme ผ่าน ThemeTabs และแสดง Theme กับ Tags บนการ์ดและหน้ารายละเอียด API รองรับ year, theme หรือ category และ tag ร่วมกัน UI ปัจจุบันไม่มีตัวกรอง Year หรือ Tags แยก และไม่ได้แสดง Year เป็นช่องแยก การทดสอบนี้ไม่ได้ยืนยันการแสดงผลบน Vercel กับ schema จริง
