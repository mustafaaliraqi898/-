/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useCallback, useEffect, useRef, useState } from 'react';
import { AbsencesView } from './components/absences/AbsencesView';
import { AuditLogView } from './components/audit/AuditLogView';
import { ConfirmDialog } from './components/common/ConfirmDialog';
import { ToastContainer, type ToastItem, type ToastType } from './components/common/Toast';
import { DashboardView } from './components/dashboard/DashboardView';
import { GradesView } from './components/grades/GradesView';
import { Header } from './components/layout/Header';
import { Sidebar } from './components/layout/Sidebar';
import { MonthlyRegisterView } from './components/monthly/MonthlyRegisterView';
import { ReportsCenterView } from './components/reports/ReportsCenterView';
import { SettingsView, type SettingsTabId } from './components/settings/SettingsView';
import { StudentsView } from './components/students/StudentsView';
import { NumberDisplayProvider } from './contexts/NumberDisplayContext';
import { schoolService } from './services/schoolService';
import type {
  AcademicYear,
  DashboardStats,
  GradeWithSections,
  NavSectionId,
  SchoolSettings,
  StudentListSummary,
  StudentPageSize,
  StudentRecord,
  StudentStatus,
} from './types/school';

const THEME_STORAGE_KEY = 'iraqi_school_absence_theme';

export default function App() {
  const [activeSection, setActiveSection] = useState<NavSectionId>('dashboard');
  const [settingsTab, setSettingsTab] = useState<SettingsTabId>('general');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [logoutDialogOpen, setLogoutDialogOpen] = useState(false);

  const [isDark, setIsDark] = useState<boolean>(() => {
    try {
      return localStorage.getItem(THEME_STORAGE_KEY) === 'dark';
    } catch {
      return false;
    }
  });

  useEffect(() => {
    document.documentElement.classList.toggle('dark', isDark);
    try {
      localStorage.setItem(THEME_STORAGE_KEY, isDark ? 'dark' : 'light');
    } catch {
      // ignore storage errors
    }
  }, [isDark]);

  // Core data state
  const [settings, setSettings] = useState<SchoolSettings | null>(null);
  const [academicYears, setAcademicYears] = useState<AcademicYear[]>([]);
  const [selectedYearId, setSelectedYearId] = useState<number | null>(null);
  const [dashboardStats, setDashboardStats] = useState<DashboardStats | null>(null);
  const [grades, setGrades] = useState<GradeWithSections[]>([]);
  const [students, setStudents] = useState<StudentRecord[]>([]);
  const [loadingCore, setLoadingCore] = useState(true);
  const [loadingStudents, setLoadingStudents] = useState(false);

  // Student filters, sorting & pagination
  const [search, setSearch] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [filterGradeId, setFilterGradeId] = useState<number | null>(null);
  const [filterSectionId, setFilterSectionId] = useState<number | null>(null);
  const [filterStatus, setFilterStatus] = useState<StudentStatus | 'all'>('active');
  const [sortBy, setSortBy] = useState<
    'full_name' | 'registry_number' | 'grade_name' | 'enrollment_date'
  >('full_name');
  const [sortDir, setSortDir] = useState<'asc' | 'desc'>('asc');
  const [studentPage, setStudentPage] = useState(1);
  const [studentPageSize, setStudentPageSize] = useState<StudentPageSize>(25);
  const [studentsTotal, setStudentsTotal] = useState(0);
  const [studentsTotalPages, setStudentsTotalPages] = useState(1);
  const [studentsSummary, setStudentsSummary] = useState<StudentListSummary>({
    total: 0,
    activeCount: 0,
    withRegistry: 0,
    representedGrades: 0,
  });
  const studentsReqIdRef = useRef(0);
  const skipNextStudentPageFetchRef = useRef(false);

  // Dashboard filters
  const [dashboardGradeId, setDashboardGradeId] = useState<number | null>(null);
  const [dashboardStageId, setDashboardStageId] = useState<number | null>(null);

  // Toasts
  const [toasts, setToasts] = useState<ToastItem[]>([]);

  const notify = useCallback((type: ToastType, message: string) => {
    const id = `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
    setToasts((prev) => [...prev, { id, type, message }]);
    setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 5500);
  }, []);

  const dismissToast = useCallback((id: string) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const loadCoreMetadata = useCallback(async () => {
    try {
      const [settingsData, yearsData] = await Promise.all([
        schoolService.getSettings(),
        schoolService.listAcademicYears(),
      ]);
      setSettings(settingsData);
      setAcademicYears(yearsData);
      setSelectedYearId((prev) => {
        if (prev && yearsData.some((y) => y.id === prev)) return prev;
        return settingsData.academic_year_id ?? yearsData.find((y) => y.is_active === 1)?.id ?? null;
      });
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'تعذر تحميل إعدادات المدرسة.');
    }
  }, [notify]);

  const loadYearScopedData = useCallback(
    async (
      yearId: number | null,
      gradeId: number | null = dashboardGradeId,
      stageId: number | null = dashboardStageId
    ) => {
      if (!yearId) return;
      setLoadingCore(true);
      try {
        const [statsData, gradesData] = await Promise.all([
          schoolService.getDashboardStats(yearId, {
            grade_id: gradeId ?? undefined,
            stage_id: stageId ?? undefined,
          }),
          schoolService.listGrades(yearId),
        ]);
        setDashboardStats(statsData);
        setGrades(gradesData);
      } catch (err) {
        notify('error', err instanceof Error ? err.message : 'تعذر تحميل البيانات الأساسية.');
      } finally {
        setLoadingCore(false);
      }
    },
    [dashboardGradeId, dashboardStageId, notify]
  );

  useEffect(() => {
    if (search === debouncedSearch) return;
    if (search === '') {
      setDebouncedSearch('');
      setStudentPage(1);
      return;
    }
    const timer = window.setTimeout(() => {
      setDebouncedSearch(search);
      setStudentPage(1);
    }, 180);
    return () => window.clearTimeout(timer);
  }, [search, debouncedSearch]);

  const loadStudents = useCallback(async () => {
    if (!selectedYearId) return;
    const reqId = ++studentsReqIdRef.current;
    setLoadingStudents(true);
    try {
      const result = await schoolService.listStudentsPaginated({
        academic_year_id: selectedYearId,
        search: debouncedSearch || undefined,
        grade_id: filterGradeId,
        section_id: filterSectionId,
        status: filterStatus,
        sort_by: sortBy,
        sort_dir: sortDir,
        page: studentPage,
        page_size: studentPageSize,
      });
      if (reqId !== studentsReqIdRef.current) return;
      setStudents(result.items);
      setStudentsTotal(result.total);
      setStudentsTotalPages(result.total_pages);
      setStudentsSummary(result.summary);
      if (result.page !== studentPage) {
        skipNextStudentPageFetchRef.current = true;
        setStudentPage(result.page);
      }
    } catch (err) {
      if (reqId !== studentsReqIdRef.current) return;
      notify('error', err instanceof Error ? err.message : 'تعذر تحميل قائمة الطلاب.');
    } finally {
      if (reqId === studentsReqIdRef.current) {
        setLoadingStudents(false);
      }
    }
  }, [
    selectedYearId,
    debouncedSearch,
    filterGradeId,
    filterSectionId,
    filterStatus,
    sortBy,
    sortDir,
    studentPage,
    studentPageSize,
    notify,
  ]);

  useEffect(() => {
    void loadCoreMetadata();
  }, [loadCoreMetadata]);

  useEffect(() => {
    if (selectedYearId) {
      void loadYearScopedData(selectedYearId);
    }
  }, [selectedYearId, loadYearScopedData]);

  useEffect(() => {
    if (!selectedYearId || activeSection !== 'students') return;
    if (skipNextStudentPageFetchRef.current) {
      skipNextStudentPageFetchRef.current = false;
      return;
    }
    void loadStudents();
  }, [selectedYearId, activeSection, loadStudents]);

  const refreshAll = useCallback(async () => {
    await loadCoreMetadata();
    if (selectedYearId) {
      const tasks: Array<Promise<unknown>> = [loadYearScopedData(selectedYearId)];
      if (activeSection === 'students') {
        tasks.push(loadStudents());
      }
      await Promise.all(tasks);
    }
  }, [loadCoreMetadata, loadYearScopedData, loadStudents, selectedYearId, activeSection]);

  const handleFilterGradeChange = useCallback((gradeId: number | null) => {
    setFilterGradeId(gradeId);
    setStudentPage(1);
  }, []);

  const handleFilterSectionChange = useCallback((sectionId: number | null) => {
    setFilterSectionId(sectionId);
    setStudentPage(1);
  }, []);

  const handleFilterStatusChange = useCallback((status: StudentStatus | 'all') => {
    setFilterStatus(status);
    setStudentPage(1);
  }, []);

  const handleStudentPageSizeChange = useCallback((nextSize: StudentPageSize) => {
    setStudentPageSize(nextSize);
    setStudentPage(1);
  }, []);

  const handleSortChange = useCallback(
    (col: 'full_name' | 'registry_number' | 'grade_name' | 'enrollment_date') => {
      if (sortBy === col) {
        setSortDir((prev) => (prev === 'asc' ? 'desc' : 'asc'));
      } else {
        setSortBy(col);
        setSortDir('asc');
      }
      setStudentPage(1);
    },
    [sortBy]
  );

  const handleCloseMobile = useCallback(() => {
    setMobileMenuOpen(false);
  }, []);

  const handleRequestLogout = useCallback(() => {
    setLogoutDialogOpen(true);
  }, []);

  const handleConfirmLogout = useCallback(() => {
    setLogoutDialogOpen(false);
    if (schoolService.isElectron()) {
      window.close();
      return;
    }
    try {
      window.sessionStorage.clear();
    } catch {
      // ignore storage errors
    }
    setSearch('');
    setDebouncedSearch('');
    setFilterGradeId(null);
    setFilterSectionId(null);
    setFilterStatus('all');
    setStudentPage(1);
    setDashboardGradeId(null);
    setDashboardStageId(null);
    setActiveSection('dashboard');
    notify('info', 'تمت إعادة ضبط الجلسة والعودة إلى الصفحة الرئيسية. لا يتطلب النظام حالياً تسجيل دخول بحساب.');
  }, [notify]);

  const isElectronApp = schoolService.isElectron();

  return (
    <NumberDisplayProvider mode={settings?.number_display_mode ?? 'english'}>
      <div className="no-print min-h-dvh md:h-dvh md:overflow-hidden flex bg-[#F3F5F4] dark:bg-slate-950 text-slate-900 dark:text-slate-100">
        <Sidebar
          activeSection={activeSection}
          onSelectSection={setActiveSection}
          schoolName={settings?.school_name ?? 'المدرسة النموذجية'}
          mobileOpen={mobileMenuOpen}
          onCloseMobile={handleCloseMobile}
          onRequestLogout={handleRequestLogout}
        />

        <div className="flex-1 flex flex-col min-w-0 md:overflow-hidden">
        <Header
          activeSection={activeSection}
          schoolName={settings?.school_name ?? 'المدرسة النموذجية'}
          academicYears={academicYears}
          selectedYearId={selectedYearId}
          onSelectYear={(yearId) => {
            setSelectedYearId(yearId);
            setFilterGradeId(null);
            setFilterSectionId(null);
            setStudentPage(1);
            setDashboardGradeId(null);
            setDashboardStageId(null);
          }}
          isDark={isDark}
          onToggleTheme={() => setIsDark((d) => !d)}
          mobileMenuOpen={mobileMenuOpen}
          onOpenMobileMenu={() => setMobileMenuOpen(true)}
        />

        <main className="flex-1 min-w-0 md:overflow-y-auto p-3.5 sm:p-5 lg:p-6">
          <div className="max-w-[1440px] w-full mx-auto">
          {activeSection === 'dashboard' && (
            <DashboardView
              stats={dashboardStats}
              grades={grades}
              loading={loadingCore}
              selectedGradeId={dashboardGradeId}
              selectedStageId={dashboardStageId}
              onFilterChange={({ gradeId, stageId }) => {
                setDashboardGradeId(gradeId);
                setDashboardStageId(stageId);
              }}
              onNavigateSection={setActiveSection}
            />
          )}

          {activeSection === 'grades' && (
            <GradesView
              grades={grades}
              loading={loadingCore}
              onRefresh={refreshAll}
              onNotify={notify}
            />
          )}

          {activeSection === 'students' && (
            <StudentsView
              students={students}
              total={studentsTotal}
              page={studentPage}
              pageSize={studentPageSize}
              totalPages={studentsTotalPages}
              summary={studentsSummary}
              grades={grades}
              academicYears={academicYears}
              selectedYearId={selectedYearId}
              loading={loadingStudents}
              search={search}
              filterGradeId={filterGradeId}
              filterSectionId={filterSectionId}
              filterStatus={filterStatus}
              sortBy={sortBy}
              sortDir={sortDir}
              onSearchChange={setSearch}
              onFilterGradeChange={handleFilterGradeChange}
              onFilterSectionChange={handleFilterSectionChange}
              onFilterStatusChange={handleFilterStatusChange}
              onSortChange={handleSortChange}
              onPageChange={setStudentPage}
              onPageSizeChange={handleStudentPageSizeChange}
              onRefresh={refreshAll}
              onNotify={notify}
            />
          )}

          {activeSection === 'absences' && (
            <AbsencesView
              grades={grades}
              academicYears={academicYears}
              selectedYearId={selectedYearId}
              onSelectYear={(yearId) => {
                setSelectedYearId(yearId);
                setFilterGradeId(null);
                setFilterSectionId(null);
                setStudentPage(1);
              }}
              onRefreshGlobalStats={async () => {
                if (selectedYearId) {
                  await loadYearScopedData(selectedYearId);
                }
              }}
              onNotify={notify}
            />
          )}

          {activeSection === 'monthly' && (
            <MonthlyRegisterView
              grades={grades}
              academicYears={academicYears}
              selectedYearId={selectedYearId}
              onSelectYear={(yearId) => {
                setSelectedYearId(yearId);
                setFilterGradeId(null);
                setFilterSectionId(null);
                setStudentPage(1);
              }}
              onNotify={notify}
            />
          )}

          {activeSection === 'reports' && (
            <ReportsCenterView
              settings={settings}
              grades={grades}
              academicYears={academicYears}
              selectedYearId={selectedYearId}
              onSelectYear={(yearId) => {
                setSelectedYearId(yearId);
                setFilterGradeId(null);
                setFilterSectionId(null);
                setStudentPage(1);
              }}
              onRefreshCore={refreshAll}
              onOpenLegalSettings={() => {
                setSettingsTab('legal');
                setActiveSection('settings');
              }}
              onNotify={notify}
            />
          )}

          {activeSection === 'audit' && <AuditLogView onNotify={notify} />}

          {activeSection === 'settings' && (
            <SettingsView
              settings={settings}
              academicYears={academicYears}
              grades={grades}
              selectedYearId={selectedYearId}
              initialTab={settingsTab}
              onRefresh={refreshAll}
              onNotify={notify}
            />
          )}
          </div>
        </main>
      </div>

      <ConfirmDialog
        open={logoutDialogOpen}
        title={isElectronApp ? 'تسجيل الخروج وإغلاق البرنامج' : 'تسجيل الخروج من الجلسة'}
        message={
          isElectronApp
            ? 'هل تريد إغلاق نظام إدارة الغيابات المدرسية؟ سيتم إنشاء نسخة احتياطية تلقائية قبل الإغلاق إذا كانت مفعّلة في الإعدادات.'
            : 'لا يتطلب النظام حالياً تسجيل دخول بحساب مستخدم. هل تريد إنهاء الجلسة الحالية وإعادة ضبط الفلاتر والعودة إلى الصفحة الرئيسية؟'
        }
        confirmLabel={isElectronApp ? 'خروج وإغلاق' : 'تأكيد الخروج'}
        cancelLabel="إلغاء"
        danger
        onConfirm={handleConfirmLogout}
        onCancel={() => setLogoutDialogOpen(false)}
      />

      <ToastContainer toasts={toasts} onDismiss={dismissToast} />
      </div>
    </NumberDisplayProvider>
  );
}
