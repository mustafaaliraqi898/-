import assert from 'node:assert/strict';
import http from 'node:http';
import { performance } from 'node:perf_hooks';
import express from 'express';
import { createDatabaseConnection } from '../server/db/connection';
import { createApiRouter } from '../server/routes/api';
import { createGrade } from '../server/services/gradeService';
import { getSchoolSettings } from '../server/services/settingsService';
import {
  ALLOWED_STUDENT_PAGE_SIZES,
  DEFAULT_STUDENT_PAGE_SIZE,
  deleteStudent,
  listStudents,
  listStudentsPaginated,
} from '../server/services/studentService';
import type { PaginatedStudentsResponse, StudentPageSize, StudentRecord } from '../src/types/school';

async function fetchJson<T>(baseUrl: string, urlPath: string): Promise<{ status: number; body: T }> {
  return new Promise((resolve, reject) => {
    http
      .get(`${baseUrl}${urlPath}`, (res) => {
        let data = '';
        res.on('data', (chunk) => {
          data += chunk;
        });
        res.on('end', () => {
          try {
            resolve({ status: res.statusCode ?? 0, body: JSON.parse(data) as T });
          } catch (err) {
            reject(err);
          }
        });
      })
      .on('error', reject);
  });
}

async function runTests() {
  const results: Array<{ name: string; ok: boolean; error?: string }> = [];

  async function test(name: string, fn: () => Promise<void> | void) {
    try {
      await fn();
      results.push({ name, ok: true });
      console.log(`PASS: ${name}`);
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      results.push({ name, ok: false, error: msg });
      console.error(`FAIL: ${name} -> ${msg}`);
    }
  }

  const db = createDatabaseConnection(':memory:');
  const settings = getSchoolSettings(db);
  const yearId = settings.academic_year_id!;

  const g1 = createGrade(db, { name: 'الأول المتوسط', initial_sections: ['أ', 'ب'] });
  const g2 = createGrade(db, { name: 'الثاني المتوسط', initial_sections: ['أ', 'ب'] });
  const g1SecA = g1.sections[0].id;
  const g1SecB = g1.sections[1].id;
  const g2SecA = g2.sections[0].id;
  const g2SecB = g2.sections[1].id;

  const insertStudentStmt = db.prepare(
    `INSERT INTO students (student_uid, registry_number, full_name, phone, status)
     VALUES (?, ?, ?, ?, ?)`
  );
  const insertEnrollStmt = db.prepare(
    `INSERT INTO student_enrollments (student_id, academic_year_id, grade_id, section_id, enrollment_date, is_current)
     VALUES (?, ?, ?, ?, ?, 1)`
  );

  await test('1. Empty dataset returns safe page 1 with zero totals', () => {
    const res = listStudentsPaginated(db, { academic_year_id: yearId });
    assert.equal(res.total, 0);
    assert.equal(res.items.length, 0);
    assert.equal(res.page, 1);
    assert.equal(res.page_size, DEFAULT_STUDENT_PAGE_SIZE);
    assert.equal(res.total_pages, 1);
    assert.deepEqual(res.summary, {
      total: 0,
      activeCount: 0,
      withRegistry: 0,
      representedGrades: 0,
    });
  });

  await test('2. Small dataset (7 students) fits in one page with accurate summary', () => {
    const insertFew = db.transaction(() => {
      for (let i = 1; i <= 7; i += 1) {
        const reg = i <= 5 ? `REG-SMALL-${i}` : null;
        const info = insertStudentStmt.run(
          `STU-S-${i}`,
          reg,
          `طالب صغير رقم ${i}`,
          `077000000${i}`,
          'active'
        );
        insertEnrollStmt.run(info.lastInsertRowid, yearId, g1.id, g1SecA, '2025-09-01');
      }
    });
    insertFew();

    const res = listStudentsPaginated(db, { academic_year_id: yearId });
    assert.equal(res.total, 7);
    assert.equal(res.items.length, 7);
    assert.equal(res.page, 1);
    assert.equal(res.page_size, 25);
    assert.equal(res.total_pages, 1);
    assert.deepEqual(res.summary, {
      total: 7,
      activeCount: 7,
      withRegistry: 5,
      representedGrades: 1,
    });
  });

  // Seed up to 1,253 active students + 47 non-active students (1,300 total)
  const TOTAL_ACTIVE = 1253;
  const TOTAL_INACTIVE = 47;
  const TOTAL_ALL = TOTAL_ACTIVE + TOTAL_INACTIVE;

  await test('3. Large dataset (1,300 students) supports 10/25/50/100 page sizes and fallback to 25', () => {
    const placements = [
      { gradeId: g1.id, sectionId: g1SecA },
      { gradeId: g1.id, sectionId: g1SecB },
      { gradeId: g2.id, sectionId: g2SecA },
      { gradeId: g2.id, sectionId: g2SecB },
    ];
    const insertMany = db.transaction(() => {
      for (let i = 8; i <= TOTAL_ACTIVE; i += 1) {
        const p = placements[i % placements.length];
        // Intentionally repeat some names to verify deterministic tie-breaking by st.id DESC
        const name =
          i % 50 === 0
            ? 'محمد علي حسن'
            : i === 1111
              ? 'زيد كاظم المميز النادر'
              : `طالب تجريبي ${String(i).padStart(4, '0')}`;
        const reg = i % 3 === 0 ? null : `REG-${String(i).padStart(5, '0')}`;
        const phone = i === 1111 ? '07819998877' : `0771${String(i).padStart(7, '0')}`;
        const info = insertStudentStmt.run(`STU-${i}`, reg, name, phone, 'active');
        insertEnrollStmt.run(info.lastInsertRowid, yearId, p.gradeId, p.sectionId, '2025-09-15');
      }
      const statuses = ['transferred_out', 'graduated', 'archived'] as const;
      for (let i = 1; i <= TOTAL_INACTIVE; i += 1) {
        const status = statuses[i % statuses.length];
        const info = insertStudentStmt.run(
          `STU-IN-${i}`,
          `REG-IN-${i}`,
          `طالب غير مستمر ${i}`,
          null,
          status
        );
        insertEnrollStmt.run(info.lastInsertRowid, yearId, g2.id, g2SecB, '2024-09-15');
      }
    });
    insertMany();

    for (const size of ALLOWED_STUDENT_PAGE_SIZES) {
      const res = listStudentsPaginated(db, { academic_year_id: yearId, page_size: size });
      assert.equal(res.total, TOTAL_ACTIVE);
      assert.equal(res.page, 1);
      assert.equal(res.page_size, size);
      assert.equal(res.items.length, Math.min(size, TOTAL_ACTIVE));
      assert.equal(res.total_pages, Math.ceil(TOTAL_ACTIVE / size));
      assert.equal(res.summary.total, TOTAL_ACTIVE);
      assert.equal(res.summary.activeCount, TOTAL_ACTIVE);
      assert.equal(res.summary.representedGrades, 2);
    }

    // Invalid page sizes fall back to 25
    const invalidRes = listStudentsPaginated(db, {
      academic_year_id: yearId,
      page_size: 33 as StudentPageSize,
    });
    assert.equal(invalidRes.page_size, 25);
    assert.equal(invalidRes.items.length, 25);
  });

  await test('4. Navigating every page covers all 1,253 students with zero duplicates or omissions', () => {
    const allUnpaginated = listStudents(db, {
      academic_year_id: yearId,
      status: 'active',
      sort_by: 'full_name',
      sort_dir: 'asc',
    });
    assert.equal(allUnpaginated.length, TOTAL_ACTIVE);

    const seen = new Set<number>();
    const collectedIds: number[] = [];
    const totalPages = Math.ceil(TOTAL_ACTIVE / 100);

    const t0 = performance.now();
    for (let p = 1; p <= totalPages; p += 1) {
      const pageRes = listStudentsPaginated(db, {
        academic_year_id: yearId,
        status: 'active',
        sort_by: 'full_name',
        sort_dir: 'asc',
        page: p,
        page_size: 100,
      });
      assert.equal(pageRes.page, p);
      for (const st of pageRes.items) {
        assert.equal(seen.has(st.id), false, `Duplicate student id ${st.id} on page ${p}`);
        seen.add(st.id);
        collectedIds.push(st.id);
      }
    }
    const elapsedMs = performance.now() - t0;
    assert.equal(collectedIds.length, TOTAL_ACTIVE);
    assert.deepEqual(
      collectedIds,
      allUnpaginated.map((s) => s.id),
      'Paginated order must match full listStudents order identically'
    );
    assert.ok(elapsedMs < 1500, `Expected fast pagination across all pages, took ${elapsedMs}ms`);
    console.log(`   (13 pages of 100 fetched in ${elapsedMs.toFixed(2)}ms)`);
  });

  await test('5. Search finds student located on a later page and filters combine accurately', () => {
    const byName = listStudentsPaginated(db, {
      academic_year_id: yearId,
      search: 'المميز النادر',
      page: 1,
      page_size: 25,
    });
    assert.equal(byName.total, 1);
    assert.equal(byName.items.length, 1);
    assert.equal(byName.items[0].student_uid, 'STU-1111');
    assert.equal(byName.summary.representedGrades, 1);

    const byReg = listStudentsPaginated(db, {
      academic_year_id: yearId,
      search: 'REG-01111',
    });
    assert.equal(byReg.total, 1);
    assert.equal(byReg.items[0].student_uid, 'STU-1111');

    const byPhone = listStudentsPaginated(db, {
      academic_year_id: yearId,
      search: '07819998877',
    });
    assert.equal(byPhone.total, 1);

    const filteredAll = listStudents(db, {
      academic_year_id: yearId,
      grade_id: g2.id,
      section_id: g2SecB,
      status: 'all',
      sort_by: 'registry_number',
      sort_dir: 'desc',
    });
    const filteredPage1 = listStudentsPaginated(db, {
      academic_year_id: yearId,
      grade_id: g2.id,
      section_id: g2SecB,
      status: 'all',
      sort_by: 'registry_number',
      sort_dir: 'desc',
      page: 1,
      page_size: 10,
    });
    assert.equal(filteredPage1.total, filteredAll.length);
    assert.equal(filteredPage1.items.length, 10);
    assert.equal(
      filteredPage1.summary.activeCount,
      filteredAll.filter((s) => s.status === 'active').length
    );
    assert.equal(
      filteredPage1.summary.withRegistry,
      filteredAll.filter((s) => Boolean(s.registry_number && s.registry_number.trim())).length
    );

    const noMatch = listStudentsPaginated(db, {
      academic_year_id: yearId,
      search: 'اسم_غير_موجود_اطلاقا_XYZ',
    });
    assert.equal(noMatch.total, 0);
    assert.equal(noMatch.items.length, 0);
    assert.equal(noMatch.total_pages, 1);
    assert.equal(noMatch.page, 1);
  });

  await test('6. Out-of-range pages clamp safely and deleting sole last-page student shifts to new last page', () => {
    const clampedHigh = listStudentsPaginated(db, {
      academic_year_id: yearId,
      page: 99999,
      page_size: 25,
    });
    assert.equal(clampedHigh.page, Math.ceil(TOTAL_ACTIVE / 25));
    assert.equal(clampedHigh.items.length, TOTAL_ACTIVE % 25); // 3 items on page 51

    const clampedLow = listStudentsPaginated(db, {
      academic_year_id: yearId,
      page: -4,
      page_size: 25,
    });
    assert.equal(clampedLow.page, 1);

    // Delete all 3 students on page 51 so total drops from 1,253 to 1,250 (50 pages exact)
    for (const st of clampedHigh.items) {
      deleteStudent(db, st.id);
    }

    const afterDelete = listStudentsPaginated(db, {
      academic_year_id: yearId,
      page: 51,
      page_size: 25,
    });
    assert.equal(afterDelete.total, 1250);
    assert.equal(afterDelete.total_pages, 50);
    assert.equal(afterDelete.page, 50);
    assert.equal(afterDelete.items.length, 25);
  });

  await test('7. HTTP GET /api/students/paginated works alongside unpaginated GET /api/students and /:id', async () => {
    const app = express();
    app.use(express.json());
    app.use('/api', createApiRouter(() => db));
    const server = http.createServer(app);
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
    const addr = server.address();
    assert.ok(addr && typeof addr === 'object');
    const baseUrl = `http://127.0.0.1:${addr.port}`;

    try {
      const paged = await fetchJson<PaginatedStudentsResponse>(
        baseUrl,
        `/api/students/paginated?academic_year_id=${yearId}&status=all&page=2&page_size=50`
      );
      assert.equal(paged.status, 200);
      assert.equal(paged.body.total, TOTAL_ALL - 3);
      assert.equal(paged.body.page, 2);
      assert.equal(paged.body.page_size, 50);
      assert.equal(paged.body.items.length, 50);
      assert.equal(paged.body.total_pages, Math.ceil((TOTAL_ALL - 3) / 50));

      // Invalid params do not 500 or 400
      const badParams = await fetchJson<PaginatedStudentsResponse>(
        baseUrl,
        `/api/students/paginated?academic_year_id=${yearId}&page=abc&page_size=999`
      );
      assert.equal(badParams.status, 200);
      assert.equal(badParams.body.page, 1);
      assert.equal(badParams.body.page_size, 25);

      // Unpaginated endpoint still returns ALL matching students
      const full = await fetchJson<StudentRecord[]>(
        baseUrl,
        `/api/students?academic_year_id=${yearId}&status=all`
      );
      assert.equal(full.status, 200);
      assert.equal(full.body.length, TOTAL_ALL - 3);

      // /api/students/:id still resolves normally
      const firstId = paged.body.items[0].id;
      const single = await fetchJson<StudentRecord>(baseUrl, `/api/students/${firstId}`);
      assert.equal(single.status, 200);
      assert.equal(single.body.id, firstId);
    } finally {
      await new Promise<void>((resolve) => server.close(() => resolve()));
    }
  });

  db.close();

  const passed = results.filter((r) => r.ok).length;
  console.log(`\nStudents Pagination Tests Completed: ${passed}/${results.length} passed.`);
  if (passed !== results.length) {
    process.exit(1);
  }
}

runTests().catch((err) => {
  console.error(err);
  process.exit(1);
});
