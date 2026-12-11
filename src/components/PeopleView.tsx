import React, { useState } from 'react';
import {
  Edit3,
  Phone,
  Plus,
  Shield,
  Trash2,
  UserCheck,
  UserPlus,
  Users,
  X,
} from 'lucide-react';
import type { SiteManagerRepository } from '../repositories/siteManagerRepo';
import type { Member, Site, StoreData, Worker } from '../types/models';
import { formatCurrency } from '../utils/date';
import {
  activeRecords,
  canManageMembers,
  getAssignedSiteIds,
  getVisibleMembers,
  getVisibleSites,
  getVisibleWorkers,
} from '../utils/rbac';
import { formatWorkerLabel } from '../utils/selectors';

interface PeopleViewProps {
  currentUser: Member;
  data: StoreData;
  repo: SiteManagerRepository;
  onDataChanged: () => void;
}

export const PeopleView: React.FC<PeopleViewProps> = ({
  currentUser,
  data,
  repo,
  onDataChanged,
}) => {
  const isOwner = canManageMembers(currentUser);
  const visibleSites = getVisibleSites(currentUser, data.sites, data.site_assignments);
  const visibleWorkers = getVisibleWorkers(currentUser, data.workers, data.site_assignments);
  const visibleSiteHeads = getVisibleMembers(
    currentUser,
    data.members,
    data.site_assignments
  ).filter((m) => m.role === 'site_head');

  const [peopleType, setPeopleType] = useState<'all' | 'workers' | 'heads'>('all');
  const [siteFilter, setSiteFilter] = useState<string>(
    visibleSites.length === 1 ? visibleSites[0].id : 'all'
  );
  const [search, setSearch] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [modalError, setModalError] = useState<string | null>(null);

  // Add / Edit Worker modal
  const [workerModalOpen, setWorkerModalOpen] = useState(false);
  const [editingWorker, setEditingWorker] = useState<Worker | null>(null);
  const [workerSiteId, setWorkerSiteId] = useState<string>(
    visibleSites[0] ? visibleSites[0].id : ''
  );
  const [workerName, setWorkerName] = useState('');
  const [workerPhone, setWorkerPhone] = useState('');
  const [workerWage, setWorkerWage] = useState('');
  const [workerActive, setWorkerActive] = useState(true);

  // Add / Edit Site Head modal (Owner only)
  const [headModalOpen, setHeadModalOpen] = useState(false);
  const [editingHead, setEditingHead] = useState<Member | null>(null);
  const [headName, setHeadName] = useState('');
  const [headPhone, setHeadPhone] = useState('');
  const [headPassword, setHeadPassword] = useState('');
  const [headActive, setHeadActive] = useState(true);
  const [headSiteIds, setHeadSiteIds] = useState<string[]>([]);

  const sitesById: Record<string, Site> = {};
  activeRecords(data.sites).forEach((s) => {
    sitesById[s.id] = s;
  });

  const q = search.trim().toLowerCase();

  const filteredWorkers = visibleWorkers.filter((w) => {
    if (siteFilter !== 'all' && w.site_id !== siteFilter) return false;
    if (q) {
      return (
        w.name.toLowerCase().indexOf(q) !== -1 ||
        w.phone.toLowerCase().indexOf(q) !== -1
      );
    }
    return true;
  });

  const filteredHeads = visibleSiteHeads.filter((h) => {
    const assigned = getAssignedSiteIds(h, data.site_assignments);
    if (siteFilter !== 'all' && assigned.indexOf(siteFilter) === -1) return false;
    if (q) {
      return (
        h.name.toLowerCase().indexOf(q) !== -1 ||
        h.phone.toLowerCase().indexOf(q) !== -1
      );
    }
    return true;
  });

  const openCreateWorkerModal = () => {
    setEditingWorker(null);
    const defaultSite =
      siteFilter !== 'all' ? siteFilter : visibleSites[0] ? visibleSites[0].id : '';
    setWorkerSiteId(defaultSite);
    setWorkerName('');
    setWorkerPhone('');
    setWorkerWage('');
    setWorkerActive(true);
    setModalError(null);
    setWorkerModalOpen(true);
  };

  const openEditWorkerModal = (w: Worker) => {
    setEditingWorker(w);
    setWorkerSiteId(w.site_id);
    setWorkerName(w.name);
    setWorkerPhone(w.phone);
    setWorkerWage(w.daily_wage !== null ? String(w.daily_wage) : '');
    setWorkerActive(w.active);
    setModalError(null);
    setWorkerModalOpen(true);
  };

  const handleSaveWorker = async (e: React.FormEvent) => {
    e.preventDefault();
    const wageNum = workerWage.trim() === '' ? null : Number(workerWage);
    try {
      if (editingWorker) {
        await repo.updateWorker(currentUser, editingWorker.id, {
          name: workerName,
          phone: workerPhone,
          daily_wage: wageNum,
          active: workerActive,
        });
      } else {
        await repo.createWorker(currentUser, {
          site_id: workerSiteId,
          name: workerName,
          phone: workerPhone,
          daily_wage: wageNum,
          active: workerActive,
        });
      }
      setWorkerModalOpen(false);
      setModalError(null);
      onDataChanged();
    } catch (err) {
      setModalError(err instanceof Error ? err.message : String(err));
    }
  };

  const handleDeleteWorker = async (w: Worker) => {
    if (!window.confirm(`Remove "${formatWorkerLabel(w)}" from site people list?`)) return;
    setError(null);
    try {
      await repo.deleteWorker(currentUser, w.id);
      onDataChanged();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    }
  };

  const openCreateHeadModal = () => {
    setEditingHead(null);
    setHeadName('');
    setHeadPhone('');
    setHeadPassword('');
    setHeadActive(true);
    setHeadSiteIds(siteFilter !== 'all' ? [siteFilter] : []);
    setModalError(null);
    setHeadModalOpen(true);
  };

  const openEditHeadModal = (head: Member) => {
    setEditingHead(head);
    setHeadName(head.name);
    setHeadPhone(head.phone);
    setHeadPassword('');
    setHeadActive(head.active);
    setHeadSiteIds(getAssignedSiteIds(head, data.site_assignments));
    setModalError(null);
    setHeadModalOpen(true);
  };

  const handleSaveHead = async (e: React.FormEvent) => {
    e.preventDefault();
    setModalError(null);
    try {
      if (editingHead) {
        await repo.updateMember(currentUser, editingHead.id, {
          name: headName,
          phone: headPhone,
          password: headPassword.trim() || undefined,
          active: headActive,
        });
        await repo.setMemberSites(currentUser, editingHead.id, headSiteIds);
      } else {
        await repo.createMember(currentUser, {
          name: headName,
          phone: headPhone,
          role: 'site_head',
          password: headPassword,
          active: headActive,
          siteIds: headSiteIds,
        });
      }
      setHeadModalOpen(false);
      setModalError(null);
      onDataChanged();
    } catch (err) {
      setModalError(err instanceof Error ? err.message : String(err));
    }
  };

  const showHeads = peopleType === 'all' || peopleType === 'heads';
  const showWorkers = peopleType === 'all' || peopleType === 'workers';

  return (
    <div>
      <div className="page-header">
        <div>
          <h2 className="page-title">People</h2>
          <p className="page-subtitle">
            {isOwner
              ? `${filteredWorkers.length} worker(s) & ${filteredHeads.length} Site Head(s)`
              : `${filteredWorkers.length} worker(s) • Add by Name, Phone, or both (at least 1 required)`}
          </p>
        </div>

        <div className="btn-row">
          <button
            type="button"
            className="btn btn-primary"
            onClick={openCreateWorkerModal}
            disabled={visibleSites.length === 0}
          >
            <Plus size={16} /> Add Worker
          </button>
          {isOwner && (
            <button
              type="button"
              className="btn btn-dark"
              onClick={openCreateHeadModal}
            >
              <UserPlus size={16} /> Add Site Head
            </button>
          )}
        </div>
      </div>

      {error && <div className="alert alert-error">{error}</div>}

      <div className="btn-row" style={{ marginBottom: 10 }}>
        <button
          type="button"
          className={`btn btn-sm ${peopleType === 'all' ? 'btn-dark' : 'btn-secondary'}`}
          onClick={() => setPeopleType('all')}
        >
          All ({filteredWorkers.length + filteredHeads.length})
        </button>
        <button
          type="button"
          className={`btn btn-sm ${peopleType === 'workers' ? 'btn-dark' : 'btn-secondary'}`}
          onClick={() => setPeopleType('workers')}
        >
          <UserCheck size={14} /> Workers ({filteredWorkers.length})
        </button>
        <button
          type="button"
          className={`btn btn-sm ${peopleType === 'heads' ? 'btn-dark' : 'btn-secondary'}`}
          onClick={() => setPeopleType('heads')}
        >
          <Shield size={14} /> Site Heads ({filteredHeads.length})
        </button>
      </div>

      <div className="filter-bar">
        <select
          className="select"
          value={siteFilter}
          onChange={(e) => setSiteFilter(e.target.value)}
          aria-label="Filter people by site"
        >
          {visibleSites.length > 1 && <option value="all">All Accessible Sites</option>}
          {visibleSites.map((s) => (
            <option key={s.id} value={s.id}>
              {s.name}
            </option>
          ))}
        </select>

        <input
          type="text"
          className="input"
          placeholder="Search name or phone..."
          value={search}
          onChange={(e) => setSearch(e.target.value)}
        />
      </div>

      {visibleSites.length === 0 && !isOwner ? (
        <div className="card empty-state">
          No sites assigned to you yet. Ask the Owner to assign a site first.
        </div>
      ) : (
        <>
          {/* SITE HEADS SECTION */}
          {showHeads && (
            <div style={{ marginBottom: 16 }}>
              <div className="section-title" style={{ marginBottom: 8 }}>
                <span>Site Heads ({filteredHeads.length})</span>
                {isOwner && (
                  <button
                    type="button"
                    className="btn btn-secondary btn-sm"
                    onClick={openCreateHeadModal}
                  >
                    <UserPlus size={14} /> Add Site Head
                  </button>
                )}
              </div>

              {filteredHeads.length === 0 ? (
                <div className="card empty-state" style={{ padding: 18 }}>
                  No Site Heads match this filter.
                </div>
              ) : (
                <div className="list-grid two-col">
                  {filteredHeads.map((head) => {
                    const assignedIds = getAssignedSiteIds(head, data.site_assignments);
                    return (
                      <div key={head.id} className="card" style={{ marginBottom: 0 }}>
                        <div
                          style={{
                            display: 'flex',
                            justifyContent: 'space-between',
                            alignItems: 'flex-start',
                            gap: 8,
                          }}
                        >
                          <div style={{ minWidth: 0 }}>
                            <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                              <Shield size={16} color="#2d6a5a" />
                              <span style={{ fontWeight: 700, fontSize: 15 }}>{head.name}</span>
                              <span className="badge badge-engineer">Site Head</span>
                              {!head.active && <span className="badge badge-danger">Inactive</span>}
                            </div>
                            <div
                              className="small muted"
                              style={{ marginTop: 4, display: 'flex', alignItems: 'center', gap: 5 }}
                            >
                              <Phone size={12} /> {head.phone}
                            </div>
                            <div style={{ marginTop: 6, display: 'flex', flexWrap: 'wrap', gap: 4 }}>
                              {assignedIds.length === 0 ? (
                                <span className="small muted">No sites assigned</span>
                              ) : (
                                assignedIds.map((sid) => (
                                  <span key={sid} className="badge badge-orange">
                                    {sitesById[sid] ? sitesById[sid].name : 'Site'}
                                  </span>
                                ))
                              )}
                            </div>
                          </div>

                          {isOwner && (
                            <button
                              type="button"
                              className="btn btn-secondary btn-sm"
                              onClick={() => openEditHeadModal(head)}
                            >
                              <Edit3 size={14} /> Edit
                            </button>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          {/* WORKERS SECTION */}
          {showWorkers && (
            <div>
              <div className="section-title" style={{ marginBottom: 8 }}>
                <span>Site Workers ({filteredWorkers.length})</span>
                <button
                  type="button"
                  className="btn btn-secondary btn-sm"
                  onClick={openCreateWorkerModal}
                  disabled={visibleSites.length === 0}
                >
                  <Plus size={14} /> Add Worker
                </button>
              </div>

              {filteredWorkers.length === 0 ? (
                <div className="card empty-state" style={{ padding: 18 }}>
                  No workers added yet for this filter. Tap <strong>+ Add Worker</strong> to add site workers.
                </div>
              ) : (
                <div className="list-grid two-col">
                  {filteredWorkers.map((w) => {
                    const site = sitesById[w.site_id];
                    return (
                      <div key={w.id} className="card" style={{ marginBottom: 0 }}>
                        <div
                          style={{
                            display: 'flex',
                            justifyContent: 'space-between',
                            alignItems: 'flex-start',
                            gap: 8,
                          }}
                        >
                          <div style={{ minWidth: 0 }}>
                            <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                              <UserCheck size={16} color="#4c8c64" />
                              <span style={{ fontWeight: 700, fontSize: 15 }}>
                                {w.name.trim() ? w.name : w.phone}
                              </span>
                              <span className="badge badge-active">Worker</span>
                              {!w.active && <span className="badge badge-danger">Inactive</span>}
                            </div>
                            <div
                              className="small muted"
                              style={{ marginTop: 4, display: 'flex', alignItems: 'center', gap: 5 }}
                            >
                              <Phone size={12} /> {w.phone.trim() ? w.phone : 'No phone added'}
                            </div>
                            <div className="small muted" style={{ marginTop: 3 }}>
                              Site: <strong>{site ? site.name : 'Site'}</strong>
                              {w.daily_wage !== null
                                ? ` • Wage: ${formatCurrency(w.daily_wage)}/day`
                                : ''}
                            </div>
                          </div>

                          <div className="btn-row">
                            <button
                              type="button"
                              className="btn btn-secondary btn-sm"
                              onClick={() => openEditWorkerModal(w)}
                            >
                              <Edit3 size={14} /> Edit
                            </button>
                            <button
                              type="button"
                              className="btn btn-danger btn-sm"
                              onClick={() => handleDeleteWorker(w)}
                              aria-label="Remove worker"
                            >
                              <Trash2 size={14} />
                            </button>
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}
        </>
      )}

      {/* Add / Edit Worker Modal */}
      {workerModalOpen && (
        <div className="modal-backdrop" onClick={() => setWorkerModalOpen(false)}>
          <div className="modal-panel" onClick={(e) => e.stopPropagation()}>
            <div className="modal-header">
              <h3 className="modal-title" style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                <Users size={18} color="#4c8c64" />
                {editingWorker ? 'Edit Site Worker' : 'Add Site Worker'}
              </h3>
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                onClick={() => setWorkerModalOpen(false)}
              >
                <X size={16} />
              </button>
            </div>

            <div className="alert alert-info" style={{ fontSize: 12 }}>
              Name and Phone are both optional individually, but <strong>at least one</strong> must be entered.
            </div>

            {modalError && <div className="alert alert-error">{modalError}</div>}

            <form onSubmit={handleSaveWorker} className="form-grid">
              {!editingWorker && (
                <div className="field">
                  <label htmlFor="worker-site">Site *</label>
                  <select
                    id="worker-site"
                    className="select"
                    value={workerSiteId}
                    onChange={(e) => setWorkerSiteId(e.target.value)}
                    required
                  >
                    {visibleSites.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.name}
                      </option>
                    ))}
                  </select>
                </div>
              )}

              <div className="field">
                <label htmlFor="worker-name">Worker Name (Optional if phone entered)</label>
                <input
                  id="worker-name"
                  type="text"
                  className="input"
                  placeholder="e.g., Ramesh Mistri"
                  value={workerName}
                  onChange={(e) => setWorkerName(e.target.value)}
                />
              </div>

              <div className="field">
                <label htmlFor="worker-phone">Phone Number (Optional if name entered)</label>
                <input
                  id="worker-phone"
                  type="tel"
                  inputMode="tel"
                  className="input"
                  placeholder="e.g., 9811100001"
                  value={workerPhone}
                  onChange={(e) => setWorkerPhone(e.target.value)}
                />
              </div>

              <div className="field">
                <label htmlFor="worker-wage">Daily Wage ₹ (Optional)</label>
                <input
                  id="worker-wage"
                  type="number"
                  min="0"
                  step="10"
                  className="input"
                  placeholder="e.g., 750"
                  value={workerWage}
                  onChange={(e) => setWorkerWage(e.target.value)}
                />
              </div>

              <label
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: 8,
                  fontSize: 14,
                  fontWeight: 600,
                }}
              >
                <input
                  type="checkbox"
                  checked={workerActive}
                  onChange={(e) => setWorkerActive(e.target.checked)}
                  style={{ width: 18, height: 18 }}
                />
                Active Worker (included in daily attendance)
              </label>

              <div className="btn-row" style={{ justifyContent: 'flex-end' }}>
                <button
                  type="button"
                  className="btn btn-secondary"
                  onClick={() => setWorkerModalOpen(false)}
                >
                  Cancel
                </button>
                <button type="submit" className="btn btn-primary">
                  {editingWorker ? 'Save Changes' : 'Add Worker'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Add / Edit Site Head Modal (Owner Only) */}
      {headModalOpen && isOwner && (
        <div className="modal-backdrop" onClick={() => setHeadModalOpen(false)}>
          <div className="modal-panel" onClick={(e) => e.stopPropagation()}>
            <div className="modal-header">
              <h3 className="modal-title" style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                <Shield size={18} color="#2d6a5a" />
                {editingHead ? 'Edit Site Head' : 'Add Site Head'}
              </h3>
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                onClick={() => setHeadModalOpen(false)}
              >
                <X size={16} />
              </button>
            </div>

            {modalError && <div className="alert alert-error">{modalError}</div>}

            <form onSubmit={handleSaveHead} className="form-grid">
              <div className="field">
                <label htmlFor="people-head-name">Full Name *</label>
                <input
                  id="people-head-name"
                  className="input"
                  required
                  value={headName}
                  onChange={(e) => setHeadName(e.target.value)}
                  placeholder="e.g., Rohan Desai"
                />
              </div>

              <div className="field">
                <label htmlFor="people-head-phone">Phone Number *</label>
                <input
                  id="people-head-phone"
                  type="tel"
                  inputMode="tel"
                  className="input"
                  required
                  value={headPhone}
                  onChange={(e) => setHeadPhone(e.target.value)}
                  placeholder="e.g., 9800000006"
                />
              </div>

              <div className="field">
                <label htmlFor="people-head-pass">
                  {editingHead ? 'New Password (leave blank to keep current)' : 'Login Password *'}
                </label>
                <input
                  id="people-head-pass"
                  type="text"
                  className="input"
                  required={!editingHead}
                  value={headPassword}
                  onChange={(e) => setHeadPassword(e.target.value)}
                  placeholder={editingHead ? 'Unchanged' : 'Min 4 characters'}
                />
              </div>

              <label
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: 8,
                  fontSize: 14,
                  fontWeight: 600,
                }}
              >
                <input
                  type="checkbox"
                  checked={headActive}
                  onChange={(e) => setHeadActive(e.target.checked)}
                  style={{ width: 18, height: 18 }}
                />
                Active Account (can sign in)
              </label>

              <div>
                <div style={{ fontWeight: 700, fontSize: 14, marginBottom: 6 }}>
                  Assign Sites ({headSiteIds.length} selected)
                </div>
                <div className="checkbox-list">
                  {visibleSites.map((s) => {
                    const checked = headSiteIds.indexOf(s.id) !== -1;
                    return (
                      <label key={s.id} className="checkbox-row">
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={() =>
                            setHeadSiteIds((prev) =>
                              prev.indexOf(s.id) !== -1
                                ? prev.filter((id) => id !== s.id)
                                : [...prev, s.id]
                            )
                          }
                        />
                        <span>{s.name}</span>
                      </label>
                    );
                  })}
                </div>
              </div>

              <div className="btn-row" style={{ justifyContent: 'flex-end' }}>
                <button
                  type="button"
                  className="btn btn-secondary"
                  onClick={() => setHeadModalOpen(false)}
                >
                  Cancel
                </button>
                <button type="submit" className="btn btn-primary">
                  {editingHead ? 'Save Site Head' : 'Create Site Head'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
