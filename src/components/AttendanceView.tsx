import React, { useEffect, useRef, useState } from 'react';
import {
  ArrowLeft,
  Building2,
  Calendar,
  CalendarCheck,
  CheckCircle2,
  ChevronRight,
  Clock,
  Lock,
} from 'lucide-react';
import type { SiteManagerRepository } from '../repositories/siteManagerRepo';
import type { AttendanceRecord, AttendanceStatus, Member, StoreData, Worker } from '../types/models';
import {
  canEditAttendanceDate,
  formatDisplayDate,
  MONTHS_FULL,
  pad2,
  toLocalDateString,
} from '../utils/date';
import { getVisibleAttendance, getVisibleSites } from '../utils/rbac';
import {
  computeDayAttendanceSummary,
  computeMonthDaysSummary,
  computeMonthsForYearSummary,
  formatWorkerLabel,
  getAvailableAttendanceYears,
  getSiteActiveWorkers,
} from '../utils/selectors';

const HOLD_TO_LATE_MS = 3000;

interface AttendanceViewProps {
  currentUser: Member;
  data: StoreData;
  repo: SiteManagerRepository;
  onDataChanged: () => void;
}

export const AttendanceView: React.FC<AttendanceViewProps> = ({
  currentUser,
  data,
  repo,
  onDataChanged,
}) => {
  const now = new Date();
  const todayStr = toLocalDateString(now);
  const currentYear = now.getFullYear();
  const currentMonth = now.getMonth() + 1;
  const currentYm = `${currentYear}-${pad2(currentMonth)}`;

  const visibleSites = getVisibleSites(currentUser, data.sites, data.site_assignments);
  const visibleAttendance = getVisibleAttendance(
    currentUser,
    data.attendance,
    data.site_assignments
  );

  // Drill-down state: Site -> Year -> Month -> Day
  const [selectedSiteId, setSelectedSiteId] = useState<string | null>(null);
  const [selectedYear, setSelectedYear] = useState<number | null>(null);
  const [selectedMonth, setSelectedMonth] = useState<number | null>(null);
  const [selectedDate, setSelectedDate] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const selectedSite = selectedSiteId
    ? visibleSites.find((s) => s.id === selectedSiteId) || null
    : null;

  const jumpToTodayForSite = (siteId: string) => {
    setSelectedSiteId(siteId);
    setSelectedYear(currentYear);
    setSelectedMonth(currentMonth);
    setSelectedDate(todayStr);
    setError(null);
  };

  const handleBack = () => {
    setError(null);
    if (selectedDate) {
      setSelectedDate(null);
    } else if (selectedMonth !== null) {
      setSelectedMonth(null);
    } else if (selectedYear !== null) {
      setSelectedYear(null);
    } else if (selectedSiteId !== null) {
      setSelectedSiteId(null);
    }
  };

  const handleMark = async (workerId: string, status: AttendanceStatus) => {
    if (!selectedSite || !selectedDate) return;
    setError(null);
    try {
      await repo.upsertAttendance(currentUser, selectedSite.id, workerId, selectedDate, status);
      onDataChanged();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    }
  };

  const handleLeaveClear = async (workerId: string) => {
    if (!selectedSite || !selectedDate) return;
    setError(null);
    try {
      await repo.clearAttendance(currentUser, selectedSite.id, workerId, selectedDate);
      onDataChanged();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    }
  };

  const handleMarkAllPresent = async () => {
    if (!selectedSite || !selectedDate) return;
    const siteWorkers = getSiteActiveWorkers(selectedSite.id, data.workers);
    if (siteWorkers.length === 0) return;
    setError(null);
    try {
      await repo.bulkMarkAttendance(
        currentUser,
        selectedSite.id,
        siteWorkers.map((w) => w.id),
        selectedDate,
        'present'
      );
      onDataChanged();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    }
  };

  const renderBreadcrumb = () => (
    <div
      className="card"
      style={{
        padding: '10px 12px',
        marginBottom: 12,
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'space-between',
        gap: 8,
        flexWrap: 'wrap',
      }}
    >
      <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap', fontSize: 13 }}>
        <button
          type="button"
          className="btn btn-secondary btn-sm"
          style={{ minHeight: 30, padding: '0 8px' }}
          onClick={() => {
            setSelectedSiteId(null);
            setSelectedYear(null);
            setSelectedMonth(null);
            setSelectedDate(null);
            setError(null);
          }}
        >
          Sites
        </button>

        {selectedSite && (
          <>
            <ChevronRight size={14} color="#64748b" />
            <button
              type="button"
              className="btn btn-secondary btn-sm"
              style={{ minHeight: 30, padding: '0 8px' }}
              onClick={() => {
                setSelectedYear(null);
                setSelectedMonth(null);
                setSelectedDate(null);
                setError(null);
              }}
            >
              {selectedSite.name}
            </button>
          </>
        )}

        {selectedYear !== null && (
          <>
            <ChevronRight size={14} color="#64748b" />
            <button
              type="button"
              className="btn btn-secondary btn-sm"
              style={{ minHeight: 30, padding: '0 8px' }}
              onClick={() => {
                setSelectedMonth(null);
                setSelectedDate(null);
                setError(null);
              }}
            >
              {selectedYear}
            </button>
          </>
        )}

        {selectedMonth !== null && (
          <>
            <ChevronRight size={14} color="#64748b" />
            <button
              type="button"
              className="btn btn-secondary btn-sm"
              style={{ minHeight: 30, padding: '0 8px' }}
              onClick={() => {
                setSelectedDate(null);
                setError(null);
              }}
            >
              {MONTHS_FULL[selectedMonth - 1]}
            </button>
          </>
        )}

        {selectedDate && (
          <>
            <ChevronRight size={14} color="#64748b" />
            <span className="badge badge-orange">{formatDisplayDate(selectedDate)}</span>
          </>
        )}
      </div>

      {selectedSite && (
        <button
          type="button"
          className="btn btn-secondary btn-sm"
          style={{ minHeight: 30 }}
          onClick={handleBack}
        >
          <ArrowLeft size={14} /> Back
        </button>
      )}
    </div>
  );

  return (
    <div>
      <div className="page-header">
        <div>
          <h2 className="page-title">Attendance</h2>
          <p className="page-subtitle">
            Site → Year → Month → Day • Unmarked / Absent = Leave • Hold Half Day 3s = Late
          </p>
        </div>

        {selectedSite && (
          <button
            type="button"
            className="btn btn-primary btn-sm"
            onClick={() => jumpToTodayForSite(selectedSite.id)}
          >
            <CalendarCheck size={15} /> Jump to Today
          </button>
        )}
      </div>

      {error && <div className="alert alert-error">{error}</div>}

      {selectedSite && renderBreadcrumb()}

      {/* LEVEL 1: SELECT SITE */}
      {!selectedSite && (
        <>
          {visibleSites.length === 0 ? (
            <div className="card empty-state">
              No sites available. Owner can add sites or assign you to a site.
            </div>
          ) : (
            <div className="list-grid two-col">
              {visibleSites.map((site) => {
                const siteWorkers = getSiteActiveWorkers(site.id, data.workers);
                const todaySum = computeDayAttendanceSummary(
                  site.id,
                  todayStr,
                  data.workers,
                  visibleAttendance
                );
                return (
                  <div key={site.id} className="card" style={{ marginBottom: 0 }}>
                    <div
                      style={{
                        display: 'flex',
                        justifyContent: 'space-between',
                        alignItems: 'flex-start',
                        gap: 8,
                        marginBottom: 8,
                      }}
                    >
                      <div>
                        <div style={{ fontWeight: 700, fontSize: 16, display: 'flex', alignItems: 'center', gap: 6 }}>
                          <Building2 size={16} color="#4c8c64" />
                          {site.name}
                        </div>
                        <div className="small muted">{site.location || 'No location'}</div>
                      </div>
                      <span className="badge badge-info">{siteWorkers.length} People</span>
                    </div>

                    <div className="small muted" style={{ marginBottom: 10 }}>
                      Today: <strong>{todaySum.present}</strong> Present •{' '}
                      <strong>{todaySum.halfDay}</strong> Half Day •{' '}
                      <strong>{todaySum.leave}</strong> Leave
                      {todaySum.late > 0 ? (
                        <>
                          {' '}
                          • <strong>{todaySum.late}</strong> Late
                        </>
                      ) : null}
                    </div>

                    <div className="btn-row">
                      <button
                        type="button"
                        className="btn btn-primary btn-sm"
                        onClick={() => {
                          setSelectedSiteId(site.id);
                          setSelectedYear(null);
                          setSelectedMonth(null);
                          setSelectedDate(null);
                        }}
                      >
                        <Calendar size={14} /> Open Years
                      </button>
                      <button
                        type="button"
                        className="btn btn-secondary btn-sm"
                        onClick={() => jumpToTodayForSite(site.id)}
                      >
                        <CheckCircle2 size={14} /> Today
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </>
      )}

      {/* LEVEL 2: SELECT YEAR */}
      {selectedSite && selectedYear === null && (
        <div className="list-grid two-col">
          {getAvailableAttendanceYears(selectedSite.id, visibleAttendance, now).map((yr) => {
            const yrPrefix = String(yr) + '-';
            const yrRecs = visibleAttendance.filter(
              (a) => a.site_id === selectedSite.id && a.date.indexOf(yrPrefix) === 0
            );
            const daysMarked = new Set(yrRecs.map((r) => r.date)).size;
            return (
              <div
                key={yr}
                className="card"
                style={{ cursor: 'pointer', marginBottom: 0 }}
                onClick={() => setSelectedYear(yr)}
              >
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                  <div>
                    <div style={{ fontSize: 20, fontWeight: 800 }}>{yr}</div>
                    <div className="small muted">
                      {daysMarked} day(s) with attendance logs • {yrRecs.length} mark(s)
                    </div>
                  </div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                    {yr === currentYear && <span className="badge badge-orange">Current Year</span>}
                    <ChevronRight size={18} color="#64748b" />
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* LEVEL 3: SELECT MONTH */}
      {selectedSite && selectedYear !== null && selectedMonth === null && (
        <div className="list-grid two-col">
          {computeMonthsForYearSummary(selectedSite.id, selectedYear, visibleAttendance).map((m) => {
            const ym = `${selectedYear}-${pad2(m.month)}`;
            const isCurrentMonth = ym === currentYm;
            const isFutureMonth = ym > currentYm;
            const isPastMonth = ym < currentYm;
            return (
              <div
                key={m.month}
                className="card"
                style={{
                  cursor: isFutureMonth ? 'not-allowed' : 'pointer',
                  opacity: isFutureMonth ? 0.55 : 1,
                  marginBottom: 0,
                }}
                onClick={() => {
                  if (!isFutureMonth) setSelectedMonth(m.month);
                }}
              >
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
                  <div>
                    <div style={{ fontWeight: 700, fontSize: 16 }}>
                      {m.label} {selectedYear}
                    </div>
                    <div className="small muted" style={{ marginTop: 3 }}>
                      {m.markedDays} day(s) • P: {m.presentMarks} • HD: {m.halfDayMarks}
                      {m.lateMarks > 0 ? ` • Late: ${m.lateMarks}` : ''}
                    </div>
                  </div>
                  {isCurrentMonth && <span className="badge badge-success">Editable</span>}
                  {isPastMonth && (
                    <span className="badge badge-warning">
                      {currentUser.role === 'owner' ? 'Past • Owner Edit' : 'View Only'}
                    </span>
                  )}
                  {isFutureMonth && <span className="badge badge-completed">Upcoming</span>}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* LEVEL 4: SELECT DAY */}
      {selectedSite && selectedYear !== null && selectedMonth !== null && !selectedDate && (
        <div>
          {`${selectedYear}-${pad2(selectedMonth)}` < currentYm &&
            currentUser.role !== 'owner' && (
              <div className="alert alert-info" style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                <Lock size={16} />
                <span>
                  <strong>Past Month (View-Only):</strong> Site Heads can view previous months, while only current month attendance up to today is editable.
                </span>
              </div>
            )}

          <div className="list-grid two-col">
            {computeMonthDaysSummary(
              selectedSite.id,
              selectedYear,
              selectedMonth,
              data.workers,
              visibleAttendance
            ).map((d) => {
              const isFutureDay = d.date > todayStr;
              const isToday = d.date === todayStr;
              return (
                <div
                  key={d.date}
                  className="card"
                  style={{
                    cursor: isFutureDay ? 'not-allowed' : 'pointer',
                    opacity: isFutureDay ? 0.5 : 1,
                    borderColor: isToday ? '#4c8c64' : undefined,
                    marginBottom: 0,
                  }}
                  onClick={() => {
                    if (!isFutureDay) setSelectedDate(d.date);
                  }}
                >
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
                    <div>
                      <div style={{ fontWeight: 700, fontSize: 15 }}>
                        {formatDisplayDate(d.date)}{' '}
                        {isToday && <span className="badge badge-orange">Today</span>}
                      </div>
                      {isFutureDay ? (
                        <div className="small muted">Upcoming date</div>
                      ) : d.totalWorkers === 0 ? (
                        <div className="small muted">No workers added on this site</div>
                      ) : (
                        <div className="small muted" style={{ marginTop: 3 }}>
                          Present: <strong>{d.present}</strong> • Half:{' '}
                          <strong>{d.halfDay}</strong> • Leave: <strong>{d.leave}</strong>
                          {d.late > 0 ? (
                            <>
                              {' '}
                              • Late: <strong>{d.late}</strong>
                            </>
                          ) : null}
                        </div>
                      )}
                    </div>
                    {!isFutureDay && <ChevronRight size={18} color="#64748b" />}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* LEVEL 5: DAY DETAIL & ATTENDANCE MARKING */}
      {selectedSite && selectedDate && (
        <DayDetailPanel
          currentUser={currentUser}
          siteName={selectedSite.name}
          siteId={selectedSite.id}
          selectedDate={selectedDate}
          todayStr={todayStr}
          data={data}
          visibleAttendance={visibleAttendance}
          onMark={handleMark}
          onLeaveClear={handleLeaveClear}
          onMarkAllPresent={handleMarkAllPresent}
        />
      )}
    </div>
  );
};

interface DayDetailPanelProps {
  currentUser: Member;
  siteId: string;
  siteName: string;
  selectedDate: string;
  todayStr: string;
  data: StoreData;
  visibleAttendance: AttendanceRecord[];
  onMark: (workerId: string, status: AttendanceStatus) => Promise<void>;
  onLeaveClear: (workerId: string) => Promise<void>;
  onMarkAllPresent: () => Promise<void>;
}

const DayDetailPanel: React.FC<DayDetailPanelProps> = ({
  currentUser,
  siteId,
  siteName,
  selectedDate,
  todayStr,
  data,
  visibleAttendance,
  onMark,
  onLeaveClear,
  onMarkAllPresent,
}) => {
  const siteWorkers = getSiteActiveWorkers(siteId, data.workers);
  const daySummary = computeDayAttendanceSummary(
    siteId,
    selectedDate,
    data.workers,
    visibleAttendance
  );
  const editable = canEditAttendanceDate(currentUser.role, selectedDate);
  const isToday = selectedDate === todayStr;

  const attendanceByWorker: Record<string, AttendanceRecord> = {};
  visibleAttendance.forEach((a) => {
    if (a.site_id === siteId && a.date === selectedDate) {
      attendanceByWorker[a.worker_id] = a;
    }
  });

  const showLateCard = daySummary.late > 0;

  return (
    <div>
      <div className="card">
        <div
          style={{
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            gap: 8,
            flexWrap: 'wrap',
            marginBottom: 10,
          }}
        >
          <div>
            <div style={{ fontWeight: 700, fontSize: 16 }}>
              {siteName} — {formatDisplayDate(selectedDate)}
            </div>
            <div className="small muted">
              {isToday ? 'Today' : 'Selected Day'} • {siteWorkers.length} active worker(s)
            </div>
          </div>

          {editable ? (
            siteWorkers.length > 0 && (
              <button
                type="button"
                className="btn btn-primary btn-sm"
                onClick={onMarkAllPresent}
              >
                <CheckCircle2 size={14} /> Mark All Present
              </button>
            )
          ) : (
            <span className="badge badge-warning">
              <Lock size={12} style={{ marginRight: 4 }} /> View Only
            </span>
          )}
        </div>

        {!editable && (
          <div className="alert alert-info" style={{ fontSize: 13 }}>
            Past month data is view-only for Site Heads. You can view Present, Half Day, Leave, and Late counts below.
          </div>
        )}

        {/* 3 base cards (Present, Half Day, Leave) + 4th Late card added when at least 1 worker is Late */}
        <div className={showLateCard ? 'kpi-grid' : 'kpi-grid kpi-grid-3'} style={{ marginBottom: 0 }}>
          <div className="kpi-card" style={{ padding: 10 }}>
            <div className="kpi-label">Present</div>
            <div className="kpi-value" style={{ color: '#15803d' }}>
              {daySummary.present}
            </div>
          </div>
          <div className="kpi-card" style={{ padding: 10 }}>
            <div className="kpi-label">Half Day</div>
            <div className="kpi-value" style={{ color: '#b45309' }}>
              {daySummary.halfDay}
            </div>
          </div>
          <div className="kpi-card" style={{ padding: 10 }}>
            <div className="kpi-label">Leave</div>
            <div className="kpi-value" style={{ color: '#475569' }}>
              {daySummary.leave}
            </div>
          </div>
          {showLateCard && (
            <div className="kpi-card" style={{ padding: 10, borderColor: '#c084fc', backgroundColor: '#faf5ff' }}>
              <div className="kpi-label" style={{ color: '#7e22ce' }}>Late</div>
              <div className="kpi-value" style={{ color: '#7e22ce' }}>
                {daySummary.late}
              </div>
            </div>
          )}
        </div>
      </div>

      {siteWorkers.length === 0 ? (
        <div className="card empty-state">
          No workers added on this site yet. Go to the <strong>People</strong> tab to add site workers.
        </div>
      ) : (
        <div className="list-grid">
          {siteWorkers.map((w) => {
            const rec = attendanceByWorker[w.id];
            const status =
              rec && (rec.status === 'present' || rec.status === 'half_day' || rec.status === 'late')
                ? rec.status
                : null;
            return (
              <WorkerAttendanceRow
                key={w.id}
                worker={w}
                status={status}
                editable={editable}
                onMark={onMark}
                onLeaveClear={onLeaveClear}
              />
            );
          })}
        </div>
      )}
    </div>
  );
};

interface WorkerAttendanceRowProps {
  worker: Worker;
  status: AttendanceStatus | null;
  editable: boolean;
  onMark: (workerId: string, status: AttendanceStatus) => Promise<void>;
  onLeaveClear: (workerId: string) => Promise<void>;
}

const WorkerAttendanceRow: React.FC<WorkerAttendanceRowProps> = ({
  worker,
  status,
  editable,
  onMark,
  onLeaveClear,
}) => {
  const [holdProgress, setHoldProgress] = useState(0);
  const [holding, setHolding] = useState(false);

  const holdTimerRef = useRef<number | null>(null);
  const progressTimerRef = useRef<number | null>(null);
  const holdTriggeredRef = useRef(false);
  const touchHandledRef = useRef(false);
  const holdStartRef = useRef(0);

  const clearTimers = () => {
    if (holdTimerRef.current !== null) {
      window.clearTimeout(holdTimerRef.current);
      holdTimerRef.current = null;
    }
    if (progressTimerRef.current !== null) {
      window.clearInterval(progressTimerRef.current);
      progressTimerRef.current = null;
    }
  };

  useEffect(() => {
    return () => clearTimers();
  }, []);

  const startHold = () => {
    if (!editable) return;
    clearTimers();
    holdTriggeredRef.current = false;
    holdStartRef.current = Date.now();
    setHolding(true);
    setHoldProgress(4);

    progressTimerRef.current = window.setInterval(() => {
      const elapsed = Date.now() - holdStartRef.current;
      const pct = Math.min(100, Math.round((elapsed / HOLD_TO_LATE_MS) * 100));
      setHoldProgress(pct);
    }, 50);

    holdTimerRef.current = window.setTimeout(() => {
      clearTimers();
      holdTriggeredRef.current = true;
      setHolding(false);
      setHoldProgress(0);
      void onMark(worker.id, 'late');
    }, HOLD_TO_LATE_MS);
  };

  const endHold = () => {
    if (!holding && holdTimerRef.current === null) return;
    clearTimers();
    const wasTriggered = holdTriggeredRef.current;
    setHolding(false);
    setHoldProgress(0);
    if (!wasTriggered && editable) {
      void onMark(worker.id, 'half_day');
    }
  };

  const cancelHold = () => {
    clearTimers();
    setHolding(false);
    setHoldProgress(0);
  };

  const handleTouchStart = () => {
    touchHandledRef.current = true;
    startHold();
  };

  const handleTouchEnd = (e: React.TouchEvent) => {
    e.preventDefault();
    endHold();
    window.setTimeout(() => {
      touchHandledRef.current = false;
    }, 400);
  };

  const handleMouseDown = () => {
    if (touchHandledRef.current) return;
    startHold();
  };

  const handleMouseUp = () => {
    if (touchHandledRef.current) return;
    endHold();
  };

  const remainingSec = Math.max(
    1,
    Math.ceil(((100 - holdProgress) / 100) * (HOLD_TO_LATE_MS / 1000))
  );

  return (
    <div className="card" style={{ marginBottom: 0 }}>
      <div
        style={{
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          gap: 10,
          flexWrap: 'wrap',
        }}
      >
        <div style={{ minWidth: 0 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
            <span style={{ fontWeight: 700, fontSize: 15 }}>{formatWorkerLabel(worker)}</span>
            {status === 'late' && (
              <span className="badge badge-late" style={{ display: 'inline-flex', alignItems: 'center', gap: 3 }}>
                <Clock size={11} /> Late
              </span>
            )}
          </div>
          <div className="small muted">
            {worker.name.trim() && worker.phone.trim()
              ? worker.phone
              : worker.name.trim()
              ? 'No phone'
              : 'Phone only'}
          </div>
        </div>

        {editable ? (
          <div className="att-toggle-group">
            <button
              type="button"
              className={`att-btn ${status === 'present' ? 'active-present' : ''}`}
              onClick={() => onMark(worker.id, 'present')}
            >
              Present
            </button>

            <button
              type="button"
              className={`att-btn att-hold-btn ${
                status === 'half_day' ? 'active-half' : status === 'late' ? 'active-late' : ''
              }`}
              onTouchStart={handleTouchStart}
              onTouchEnd={handleTouchEnd}
              onTouchCancel={cancelHold}
              onMouseDown={handleMouseDown}
              onMouseUp={handleMouseUp}
              onMouseLeave={cancelHold}
              onContextMenu={(e) => e.preventDefault()}
              title="Tap for Half Day, or press & hold 3s for Late"
            >
              {holding && (
                <span
                  className="att-hold-fill"
                  style={{ width: `${holdProgress}%` }}
                  aria-hidden="true"
                />
              )}
              <span className="att-hold-label">
                {holding ? (
                  <>Late in {remainingSec}s...</>
                ) : (
                  <>
                    Half Day
                    <span className="att-hold-sub">
                      {status === 'late' ? '• Marked Late' : 'Hold 3s = Late'}
                    </span>
                  </>
                )}
              </span>
            </button>

            <button
              type="button"
              className={`att-btn ${status === null ? 'active-leave' : ''}`}
              onClick={() => onLeaveClear(worker.id)}
              title="Mark as Leave (unmarked)"
            >
              Leave
            </button>
          </div>
        ) : (
          <span
            className={`badge ${
              status === 'present'
                ? 'badge-success'
                : status === 'half_day'
                ? 'badge-warning'
                : status === 'late'
                ? 'badge-late'
                : 'badge-completed'
            }`}
          >
            {status === 'present'
              ? 'Present'
              : status === 'half_day'
              ? 'Half Day'
              : status === 'late'
              ? 'Late'
              : 'Leave'}
          </span>
        )}
      </div>
    </div>
  );
};
