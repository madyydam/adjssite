import React from 'react';
import {
  Building2,
  CalendarCheck,
  ChevronRight,
  PlusCircle,
  ReceiptIndianRupee,
  UserCheck,
  Users,
} from 'lucide-react';
import type { Member, StoreData, Worker } from '../types/models';
import { formatCurrency, formatDisplayDate } from '../utils/date';
import {
  canManageSites,
  getVisibleAttendance,
  getVisibleExpenses,
} from '../utils/rbac';
import { computeDashboardMetrics, formatWorkerLabel } from '../utils/selectors';

export type AppTab =
  | 'dashboard'
  | 'sites'
  | 'bills'
  | 'people'
  | 'attendance'
  | 'account';

interface DashboardViewProps {
  currentUser: Member;
  data: StoreData;
  onNavigate: (tab: AppTab, opts?: { openAddBill?: boolean; siteId?: string }) => void;
}

export const DashboardView: React.FC<DashboardViewProps> = ({
  currentUser,
  data,
  onNavigate,
}) => {
  const metrics = computeDashboardMetrics(
    currentUser,
    data.sites,
    data.members,
    data.site_assignments,
    data.workers,
    data.expenses,
    data.attendance
  );

  const sitesById: Record<string, string> = {};
  data.sites.forEach((s) => {
    sitesById[s.id] = s.name;
  });

  const workersById: Record<string, Worker> = {};
  data.workers.forEach((w) => {
    workersById[w.id] = w;
  });

  const visibleExpenses = getVisibleExpenses(
    currentUser,
    data.expenses,
    data.site_assignments
  )
    .slice()
    .sort((a, b) => b.updated_at.localeCompare(a.updated_at))
    .slice(0, 4);

  const visibleAttendance = getVisibleAttendance(
    currentUser,
    data.attendance,
    data.site_assignments
  )
    .slice()
    .sort((a, b) => b.updated_at.localeCompare(a.updated_at))
    .slice(0, 4);

  const maxSiteTotal = metrics.siteBreakdown.reduce(
    (max, item) => (item.totalAmount > max ? item.totalAmount : max),
    0
  );

  return (
    <div>
      <div className="page-header">
        <div>
          <h2 className="page-title">
            Welcome, {currentUser.name.split(' ')[0]}
          </h2>
          <p className="page-subtitle">
            {currentUser.role === 'owner'
              ? 'Owner Overview • Tap any site to view its bills & expenses'
              : 'Site Head View • Scoped to your assigned sites'}
          </p>
        </div>

        <div className="btn-row">
          <button
            type="button"
            className="btn btn-primary"
            onClick={() => onNavigate('bills', { openAddBill: true })}
          >
            <PlusCircle size={16} /> Add Bill
          </button>
          <button
            type="button"
            className="btn btn-secondary"
            onClick={() => onNavigate('attendance')}
          >
            <CalendarCheck size={16} /> Attendance
          </button>
        </div>
      </div>

      {/* KPI Cards */}
      <div className="kpi-grid">
        <div
          className="kpi-card"
          style={{ cursor: 'pointer' }}
          onClick={() => onNavigate('sites')}
        >
          <div className="kpi-label" style={{ display: 'flex', alignItems: 'center', gap: 5 }}>
            <Building2 size={14} color="#4c8c64" />
            {currentUser.role === 'owner' ? 'Total Sites' : 'Assigned Sites'}
          </div>
          <div className="kpi-value">{metrics.totalSitesCount}</div>
          <div className="kpi-foot">
            {metrics.activeSitesCount} active • {metrics.siteHeadsCount} Site Head(s)
          </div>
        </div>

        <div
          className="kpi-card"
          style={{ cursor: 'pointer' }}
          onClick={() => onNavigate('people')}
        >
          <div className="kpi-label" style={{ display: 'flex', alignItems: 'center', gap: 5 }}>
            <Users size={14} color="#2d6a5a" />
            Site Workers (People)
          </div>
          <div className="kpi-value">{metrics.activeWorkersCount}</div>
          <div className="kpi-foot">Active workers across sites</div>
        </div>

        <div
          className="kpi-card"
          style={{ cursor: 'pointer' }}
          onClick={() => onNavigate('bills')}
        >
          <div className="kpi-label" style={{ display: 'flex', alignItems: 'center', gap: 5 }}>
            <ReceiptIndianRupee size={14} color="#15803d" />
            This Month Spend
          </div>
          <div className="kpi-value">{formatCurrency(metrics.monthExpenses)}</div>
          <div className="kpi-foot">
            All-time: {formatCurrency(metrics.totalExpenses)}
          </div>
        </div>

        <div
          className="kpi-card"
          style={{ cursor: 'pointer' }}
          onClick={() => onNavigate('attendance')}
        >
          <div className="kpi-label" style={{ display: 'flex', alignItems: 'center', gap: 5 }}>
            <UserCheck size={14} color="#b45309" />
            Today Attendance
          </div>
          <div className="kpi-value">
            {metrics.attendanceToday.present}
            <span style={{ fontSize: 13, fontWeight: 600, color: '#64748b' }}>
              {' '}
              / {metrics.attendanceToday.expectedWorkers}
            </span>
          </div>
          <div className="kpi-foot">
            {metrics.attendanceToday.halfDay} half day • {metrics.attendanceToday.leave} leave
            {metrics.attendanceToday.late > 0 ? ` • ${metrics.attendanceToday.late} late` : ''}
          </div>
        </div>
      </div>

      {/* Site-wise Expense Breakdown (Tap any site to view its bills) */}
      <div className="card">
        <div className="section-title">
          <span>Site-wise Bills &amp; Expenses</span>
          {canManageSites(currentUser) && (
            <button
              type="button"
              className="btn btn-secondary btn-sm"
              onClick={() => onNavigate('sites')}
            >
              Add / Manage Sites
            </button>
          )}
        </div>

        {metrics.siteBreakdown.length === 0 ? (
          <div className="empty-state">No sites assigned yet.</div>
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
            {metrics.siteBreakdown.map((row) => {
              const pct =
                maxSiteTotal > 0 ? Math.max(4, Math.round((row.totalAmount / maxSiteTotal) * 100)) : 0;
              return (
                <div
                  key={row.site.id}
                  style={{
                    cursor: 'pointer',
                    padding: '6px 8px',
                    borderRadius: 8,
                    backgroundColor: '#f0f7f2',
                    border: '1px solid #d5e8da',
                  }}
                  onClick={() => onNavigate('bills', { siteId: row.site.id })}
                >
                  <div
                    style={{
                      display: 'flex',
                      justifyContent: 'space-between',
                      alignItems: 'baseline',
                      gap: 8,
                      marginBottom: 5,
                    }}
                  >
                    <div style={{ fontWeight: 600, fontSize: 14 }}>
                      {row.site.name}{' '}
                      <span className={`badge badge-${row.site.status}`} style={{ marginLeft: 4 }}>
                        {row.site.status === 'on_hold' ? 'On Hold' : row.site.status}
                      </span>
                    </div>
                    <div
                      style={{
                        fontWeight: 700,
                        fontSize: 14,
                        display: 'flex',
                        alignItems: 'center',
                        gap: 4,
                      }}
                    >
                      {formatCurrency(row.totalAmount)}
                      <ChevronRight size={15} color="#64748b" />
                    </div>
                  </div>
                  <div className="progress-track">
                    <div className="progress-fill" style={{ width: `${pct}%` }} />
                  </div>
                  <div className="small muted" style={{ marginTop: 4 }}>
                    {row.billCount} bill(s) • {row.siteHeadCount} Site Head(s) • {row.workerCount}{' '}
                    worker(s) • Month: {formatCurrency(row.monthAmount)}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Recent Activity */}
      <div className="list-grid two-col" style={{ marginTop: 12 }}>
        <div className="card">
          <div className="section-title">
            <span>Recent Bills</span>
            <button
              type="button"
              className="btn btn-secondary btn-sm"
              onClick={() => onNavigate('bills')}
            >
              View All
            </button>
          </div>
          {visibleExpenses.length === 0 ? (
            <div className="empty-state">No bills recorded yet.</div>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
              {visibleExpenses.map((e) => (
                <div
                  key={e.id}
                  style={{
                    display: 'flex',
                    justifyContent: 'space-between',
                    gap: 8,
                    borderBottom: '1px solid #f1f5f9',
                    paddingBottom: 8,
                    cursor: 'pointer',
                  }}
                  onClick={() => onNavigate('bills', { siteId: e.site_id })}
                >
                  <div style={{ minWidth: 0 }}>
                    <div style={{ fontWeight: 600, fontSize: 14 }}>{e.vendor}</div>
                    <div className="small muted">
                      {sitesById[e.site_id] || 'Site'} • {e.category} • {formatDisplayDate(e.date)}
                    </div>
                  </div>
                  <div style={{ fontWeight: 700, whiteSpace: 'nowrap' }}>
                    {formatCurrency(e.amount)}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="card">
          <div className="section-title">
            <span>Recent Attendance</span>
            <button
              type="button"
              className="btn btn-secondary btn-sm"
              onClick={() => onNavigate('attendance')}
            >
              Open Tracker
            </button>
          </div>
          {visibleAttendance.length === 0 ? (
            <div className="empty-state">No attendance marked yet.</div>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
              {visibleAttendance.map((a) => {
                const worker = workersById[a.worker_id];
                return (
                  <div
                    key={a.id}
                    style={{
                      display: 'flex',
                      justifyContent: 'space-between',
                      alignItems: 'center',
                      gap: 8,
                      borderBottom: '1px solid #f1f5f9',
                      paddingBottom: 8,
                    }}
                  >
                    <div style={{ minWidth: 0 }}>
                      <div style={{ fontWeight: 600, fontSize: 14 }}>
                        {worker ? formatWorkerLabel(worker) : 'Worker'}
                      </div>
                      <div className="small muted">
                        {sitesById[a.site_id] || 'Site'} • {formatDisplayDate(a.date)}
                      </div>
                    </div>
                    <span
                      className={`badge ${
                        a.status === 'present'
                          ? 'badge-success'
                          : a.status === 'half_day'
                          ? 'badge-warning'
                          : a.status === 'late'
                          ? 'badge-late'
                          : 'badge-completed'
                      }`}
                    >
                      {a.status === 'half_day'
                        ? 'Half Day'
                        : a.status === 'present'
                        ? 'Present'
                        : a.status === 'late'
                        ? 'Late'
                        : 'Leave'}
                    </span>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
