import React, { useEffect, useState } from 'react';
import {
  Camera,
  Download,
  Edit3,
  Lock,
  Plus,
  Trash2,
  X,
} from 'lucide-react';
import type { SiteManagerRepository } from '../repositories/siteManagerRepo';
import {
  EXPENSE_CATEGORIES,
  PAYMENT_MODES,
  type Expense,
  type ExpenseCategory,
  type Member,
  type PaymentMode,
  type Site,
  type StoreData,
} from '../types/models';
import { expensesToCsv } from '../utils/csv';
import { formatCurrency, formatDisplayDate, isSameMonth, toLocalDateString } from '../utils/date';
import { compressImageFile } from '../utils/image';
import {
  canDeleteBill,
  canEditBill,
  getVisibleExpenses,
  getVisibleSites,
} from '../utils/rbac';

interface ExpensesViewProps {
  currentUser: Member;
  data: StoreData;
  repo: SiteManagerRepository;
  initialSiteFilter?: string;
  initialOpenAdd?: boolean;
  onConsumeInitialFlags: () => void;
  onDataChanged: () => void;
}

export const ExpensesView: React.FC<ExpensesViewProps> = ({
  currentUser,
  data,
  repo,
  initialSiteFilter,
  initialOpenAdd,
  onConsumeInitialFlags,
  onDataChanged,
}) => {
  const today = toLocalDateString();
  const visibleSites = getVisibleSites(currentUser, data.sites, data.site_assignments);
  const visibleExpenses = getVisibleExpenses(currentUser, data.expenses, data.site_assignments);

  const [siteFilter, setSiteFilter] = useState<string>(initialSiteFilter || 'all');
  const [categoryFilter, setCategoryFilter] = useState<string>('all');
  const [modeFilter, setModeFilter] = useState<string>('all');
  const [dateRangeMode, setDateRangeMode] = useState<'all' | 'today' | 'month' | 'custom'>('all');
  const [fromDate, setFromDate] = useState<string>(today);
  const [toDate, setToDate] = useState<string>(today);
  const [search, setSearch] = useState<string>('');
  const [error, setError] = useState<string | null>(null);
  const [modalError, setModalError] = useState<string | null>(null);

  // Add/Edit Modal
  const [modalOpen, setModalOpen] = useState(false);
  const [editingBill, setEditingBill] = useState<Expense | null>(null);
  const [siteId, setSiteId] = useState<string>(visibleSites[0] ? visibleSites[0].id : '');
  const [date, setDate] = useState<string>(today);
  const [category, setCategory] = useState<ExpenseCategory>('Materials');
  const [vendor, setVendor] = useState<string>('');
  const [amount, setAmount] = useState<string>('');
  const [paymentMode, setPaymentMode] = useState<PaymentMode>('Cash');
  const [notes, setNotes] = useState<string>('');
  const [photoDataUrl, setPhotoDataUrl] = useState<string | null>(null);
  const [photoBusy, setPhotoBusy] = useState(false);

  // Lightbox for receipt photo
  const [previewPhoto, setPreviewPhoto] = useState<string | null>(null);

  useEffect(() => {
    if (initialSiteFilter) {
      setSiteFilter(initialSiteFilter);
    }
    if (initialOpenAdd) {
      openAddModal(initialSiteFilter);
    }
    if (initialSiteFilter || initialOpenAdd) {
      onConsumeInitialFlags();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initialSiteFilter, initialOpenAdd]);

  const sitesById: Record<string, Site> = {};
  data.sites.forEach((s) => {
    sitesById[s.id] = s;
  });

  const membersById: Record<string, Member> = {};
  data.members.forEach((m) => {
    membersById[m.id] = m;
  });

  const filtered = visibleExpenses
    .filter((e) => {
      if (siteFilter !== 'all' && e.site_id !== siteFilter) return false;
      if (categoryFilter !== 'all' && e.category !== categoryFilter) return false;
      if (modeFilter !== 'all' && e.payment_mode !== modeFilter) return false;
      if (dateRangeMode === 'today' && e.date !== today) return false;
      if (dateRangeMode === 'month' && !isSameMonth(e.date, today)) return false;
      if (dateRangeMode === 'custom') {
        if (fromDate && e.date < fromDate) return false;
        if (toDate && e.date > toDate) return false;
      }
      if (search.trim()) {
        const q = search.trim().toLowerCase();
        return (
          e.vendor.toLowerCase().indexOf(q) !== -1 ||
          e.notes.toLowerCase().indexOf(q) !== -1
        );
      }
      return true;
    })
    .sort((a, b) => {
      if (b.date !== a.date) return b.date.localeCompare(a.date);
      return b.created_at.localeCompare(a.created_at);
    });

  const totalFilteredAmount = filtered.reduce((sum, e) => sum + e.amount, 0);

  const openAddModal = (preferredSiteId?: string) => {
    const defaultSite =
      preferredSiteId && visibleSites.some((s) => s.id === preferredSiteId)
        ? preferredSiteId
        : siteFilter !== 'all' && visibleSites.some((s) => s.id === siteFilter)
        ? siteFilter
        : visibleSites[0]
        ? visibleSites[0].id
        : '';
    setEditingBill(null);
    setSiteId(defaultSite);
    setDate(today);
    setCategory('Materials');
    setVendor('');
    setAmount('');
    setPaymentMode('Cash');
    setNotes('');
    setPhotoDataUrl(null);
    setModalError(null);
    setModalOpen(true);
  };

  const openEditModal = (bill: Expense) => {
    setEditingBill(bill);
    setSiteId(bill.site_id);
    setDate(bill.date);
    setCategory(bill.category);
    setVendor(bill.vendor);
    setAmount(String(bill.amount));
    setPaymentMode(bill.payment_mode);
    setNotes(bill.notes);
    setPhotoDataUrl(bill.photo_data_url);
    setModalError(null);
    setModalOpen(true);
  };

  const handlePhotoChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files && e.target.files[0];
    if (!file) return;
    setPhotoBusy(true);
    setModalError(null);
    try {
      const compressed = await compressImageFile(file, 1024, 0.72);
      setPhotoDataUrl(compressed);
    } catch (err) {
      setModalError(err instanceof Error ? err.message : 'Failed to process receipt image.');
    } finally {
      setPhotoBusy(false);
      e.target.value = '';
    }
  };

  const handleSaveBill = async (e: React.FormEvent) => {
    e.preventDefault();
    const numericAmount = Number(amount);
    try {
      if (editingBill) {
        await repo.updateExpense(currentUser, editingBill.id, {
          site_id: siteId,
          date,
          category,
          vendor,
          amount: numericAmount,
          payment_mode: paymentMode,
          notes,
          photo_data_url: photoDataUrl,
        });
      } else {
        await repo.addExpense(currentUser, {
          site_id: siteId,
          date,
          category,
          vendor,
          amount: numericAmount,
          payment_mode: paymentMode,
          notes,
          photo_data_url: photoDataUrl,
        });
      }
      setModalOpen(false);
      setModalError(null);
      onDataChanged();
    } catch (err) {
      setModalError(err instanceof Error ? err.message : String(err));
    }
  };

  const handleDeleteBill = async (bill: Expense) => {
    if (!window.confirm(`Delete bill "${bill.vendor}" (${formatCurrency(bill.amount)})?`)) {
      return;
    }
    try {
      await repo.deleteExpense(currentUser, bill.id);
      onDataChanged();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    }
  };

  const handleExportCsv = () => {
    const csv = expensesToCsv(filtered, sitesById, membersById);
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `adjs-ledger-bills-${today}.csv`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  return (
    <div>
      <div className="page-header">
        <div>
          <h2 className="page-title">Bills &amp; Expenses</h2>
          <p className="page-subtitle">
            {currentUser.role === 'owner'
              ? 'Track site-wise bills, receipts & payment modes across all sites'
              : "Add site bills & edit/delete only today's bills you created"}
          </p>
        </div>

        <div className="btn-row">
          <button
            type="button"
            className="btn btn-secondary"
            onClick={handleExportCsv}
            disabled={filtered.length === 0}
          >
            <Download size={16} /> Export CSV
          </button>
          <button
            type="button"
            className="btn btn-primary"
            onClick={() => openAddModal()}
            disabled={visibleSites.length === 0}
          >
            <Plus size={16} /> Add Bill
          </button>
        </div>
      </div>

      {error && <div className="alert alert-error">{error}</div>}

      {/* Filters */}
      <div className="card" style={{ marginBottom: 12 }}>
        <div className="filter-bar" style={{ marginBottom: dateRangeMode === 'custom' ? 8 : 0 }}>
          <select
            className="select"
            value={siteFilter}
            onChange={(e) => setSiteFilter(e.target.value)}
            aria-label="Filter by site"
          >
            <option value="all">All Visible Sites</option>
            {visibleSites.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name}
              </option>
            ))}
          </select>

          <select
            className="select"
            value={categoryFilter}
            onChange={(e) => setCategoryFilter(e.target.value)}
            aria-label="Filter by category"
          >
            <option value="all">All Categories</option>
            {EXPENSE_CATEGORIES.map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </select>

          <select
            className="select"
            value={modeFilter}
            onChange={(e) => setModeFilter(e.target.value)}
            aria-label="Filter by payment mode"
          >
            <option value="all">All Payment Modes</option>
            {PAYMENT_MODES.map((m) => (
              <option key={m} value={m}>
                {m}
              </option>
            ))}
          </select>

          <select
            className="select"
            value={dateRangeMode}
            onChange={(e) =>
              setDateRangeMode(e.target.value as 'all' | 'today' | 'month' | 'custom')
            }
            aria-label="Filter by date range"
          >
            <option value="all">All Dates</option>
            <option value="today">Today</option>
            <option value="month">This Month</option>
            <option value="custom">Custom Range</option>
          </select>

          <input
            type="text"
            className="input"
            placeholder="Search vendor or notes..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
        </div>

        {dateRangeMode === 'custom' && (
          <div className="form-grid two-col" style={{ marginBottom: 8 }}>
            <div className="field">
              <label>From Date</label>
              <input
                type="date"
                className="input"
                value={fromDate}
                onChange={(e) => setFromDate(e.target.value)}
              />
            </div>
            <div className="field">
              <label>To Date</label>
              <input
                type="date"
                className="input"
                value={toDate}
                onChange={(e) => setToDate(e.target.value)}
              />
            </div>
          </div>
        )}

        <div
          style={{
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            paddingTop: 10,
            borderTop: '1px solid #f1f5f9',
            marginTop: 4,
          }}
        >
          <span className="small muted">{filtered.length} bill(s) matching filters</span>
          <span style={{ fontWeight: 800, fontSize: 16 }}>
            Total: {formatCurrency(totalFilteredAmount)}
          </span>
        </div>
      </div>

      {/* Bills List */}
      {filtered.length === 0 ? (
        <div className="card empty-state">
          No bills found for the selected filters.
        </div>
      ) : (
        <div className="list-grid">
          {filtered.map((bill) => {
            const canEdit = canEditBill(currentUser, bill, data.site_assignments);
            const canDel = canDeleteBill(currentUser, bill, data.site_assignments);
            const siteName = sitesById[bill.site_id] ? sitesById[bill.site_id].name : 'Unknown Site';
            const creatorName = membersById[bill.created_by]
              ? membersById[bill.created_by].name
              : 'Member';

            return (
              <div key={bill.id} className="card" style={{ marginTop: 0 }}>
                <div
                  style={{
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'flex-start',
                    gap: 10,
                  }}
                >
                  <div style={{ minWidth: 0, flex: 1 }}>
                    <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, marginBottom: 4 }}>
                      <span className="badge badge-orange">{siteName}</span>
                      <span className="badge badge-neutral">{bill.category}</span>
                      <span className="badge badge-info">{bill.payment_mode}</span>
                    </div>
                    <div style={{ fontWeight: 700, fontSize: 16 }}>{bill.vendor}</div>
                    <div className="small muted" style={{ marginTop: 2 }}>
                      {formatDisplayDate(bill.date)} • Added by {creatorName}
                    </div>
                    {bill.notes && (
                      <div className="small" style={{ marginTop: 5, color: '#334155' }}>
                        {bill.notes}
                      </div>
                    )}
                  </div>

                  <div style={{ textAlign: 'right', flexShrink: 0 }}>
                    <div style={{ fontWeight: 800, fontSize: 18, color: '#132a1d' }}>
                      {formatCurrency(bill.amount)}
                    </div>
                    {bill.photo_data_url && (
                      <img
                        src={bill.photo_data_url}
                        alt="Receipt"
                        className="photo-thumb"
                        style={{ marginTop: 6 }}
                        onClick={() => setPreviewPhoto(bill.photo_data_url)}
                      />
                    )}
                  </div>
                </div>

                <div
                  className="btn-row"
                  style={{
                    marginTop: 10,
                    paddingTop: 8,
                    borderTop: '1px solid #f1f5f9',
                    justifyContent: 'space-between',
                  }}
                >
                  {canEdit || canDel ? (
                    <div className="btn-row">
                      {canEdit && (
                        <button
                          type="button"
                          className="btn btn-secondary btn-sm"
                          onClick={() => openEditModal(bill)}
                        >
                          <Edit3 size={14} /> Edit
                        </button>
                      )}
                      {canDel && (
                        <button
                          type="button"
                          className="btn btn-danger btn-sm"
                          onClick={() => handleDeleteBill(bill)}
                        >
                          <Trash2 size={14} /> Delete
                        </button>
                      )}
                    </div>
                  ) : (
                    <span className="small muted" style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                      <Lock size={12} /> Locked (only Owner or today&apos;s creator can edit)
                    </span>
                  )}

                  {bill.photo_data_url && (
                    <button
                      type="button"
                      className="btn btn-secondary btn-sm"
                      onClick={() => setPreviewPhoto(bill.photo_data_url)}
                    >
                      View Receipt
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Add/Edit Bill Modal */}
      {modalOpen && (
        <div
          className="modal-backdrop"
          onClick={() => {
            setModalOpen(false);
            setModalError(null);
          }}
        >
          <div className="modal-panel" onClick={(e) => e.stopPropagation()}>
            <div className="modal-header">
              <h3 className="modal-title">{editingBill ? 'Edit Bill' : 'Add Site Bill / Expense'}</h3>
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                onClick={() => {
                  setModalOpen(false);
                  setModalError(null);
                }}
              >
                <X size={16} />
              </button>
            </div>

            {modalError && <div className="alert alert-error">{modalError}</div>}

            <form onSubmit={handleSaveBill} className="form-grid">
              <div className="form-grid two-col">
                <div className="field">
                  <label htmlFor="bill-site">Site *</label>
                  <select
                    id="bill-site"
                    className="select"
                    required
                    value={siteId}
                    onChange={(e) => setSiteId(e.target.value)}
                  >
                    {visibleSites.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.name}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="field">
                  <label htmlFor="bill-date">Date *</label>
                  <input
                    id="bill-date"
                    type="date"
                    className="input"
                    required
                    value={date}
                    disabled={Boolean(editingBill && currentUser.role === 'site_head')}
                    onChange={(e) => setDate(e.target.value)}
                  />
                </div>
              </div>

              <div className="field">
                <label htmlFor="bill-vendor">Vendor / Bill Title *</label>
                <input
                  id="bill-vendor"
                  className="input"
                  required
                  value={vendor}
                  onChange={(e) => setVendor(e.target.value)}
                  placeholder="e.g. Ultratech Cement 50 Bags / Mason Labour"
                />
              </div>

              <div className="form-grid two-col">
                <div className="field">
                  <label htmlFor="bill-amount">Amount (₹) *</label>
                  <input
                    id="bill-amount"
                    type="number"
                    min="0.01"
                    step="0.01"
                    inputMode="decimal"
                    className="input"
                    required
                    value={amount}
                    onChange={(e) => setAmount(e.target.value)}
                    placeholder="0.00"
                  />
                </div>

                <div className="field">
                  <label htmlFor="bill-category">Category</label>
                  <select
                    id="bill-category"
                    className="select"
                    value={category}
                    onChange={(e) => setCategory(e.target.value as ExpenseCategory)}
                  >
                    {EXPENSE_CATEGORIES.map((c) => (
                      <option key={c} value={c}>
                        {c}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="field">
                <label htmlFor="bill-mode">Payment Mode</label>
                <select
                  id="bill-mode"
                  className="select"
                  value={paymentMode}
                  onChange={(e) => setPaymentMode(e.target.value as PaymentMode)}
                >
                  {PAYMENT_MODES.map((m) => (
                    <option key={m} value={m}>
                      {m}
                    </option>
                  ))}
                </select>
              </div>

              <div className="field">
                <label htmlFor="bill-notes">Notes (Optional)</label>
                <textarea
                  id="bill-notes"
                  className="textarea"
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder="Quantity, invoice no., remarks..."
                />
              </div>

              <div className="field">
                <label htmlFor="bill-photo">Bill Photo / Receipt (Optional)</label>
                <div className="btn-row">
                  <label className="btn btn-secondary" style={{ cursor: 'pointer' }}>
                    <Camera size={16} /> {photoBusy ? 'Compressing...' : 'Attach / Take Photo'}
                    <input
                      id="bill-photo"
                      type="file"
                      accept="image/*"
                      style={{ display: 'none' }}
                      onChange={handlePhotoChange}
                    />
                  </label>
                  {photoDataUrl && (
                    <>
                      <img
                        src={photoDataUrl}
                        alt="Bill preview"
                        className="photo-thumb"
                        onClick={() => setPreviewPhoto(photoDataUrl)}
                      />
                      <button
                        type="button"
                        className="btn btn-danger btn-sm"
                        onClick={() => setPhotoDataUrl(null)}
                      >
                        Remove
                      </button>
                    </>
                  )}
                </div>
              </div>

              <div className="btn-row" style={{ justifyContent: 'flex-end' }}>
                <button
                  type="button"
                  className="btn btn-secondary"
                  onClick={() => {
                    setModalOpen(false);
                    setModalError(null);
                  }}
                >
                  Cancel
                </button>
                <button type="submit" className="btn btn-primary" disabled={photoBusy}>
                  {editingBill ? 'Save Bill' : 'Add Bill'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Full Photo Preview Modal */}
      {previewPhoto && (
        <div className="modal-backdrop" onClick={() => setPreviewPhoto(null)}>
          <div className="modal-panel" onClick={(e) => e.stopPropagation()}>
            <div className="modal-header">
              <h3 className="modal-title">Bill Receipt Photo</h3>
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                onClick={() => setPreviewPhoto(null)}
              >
                <X size={16} />
              </button>
            </div>
            <img src={previewPhoto} alt="Receipt full view" className="photo-full" />
          </div>
        </div>
      )}
    </div>
  );
};
