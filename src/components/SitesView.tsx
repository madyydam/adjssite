import React, { useState } from 'react';
import {
  Building2,
  ChevronRight,
  Edit3,
  Link2,
  MapPin,
  Plus,
  Shield,
  Trash2,
  UserPlus,
  Users,
  X,
} from 'lucide-react';
import type {
  NewSiteHeadDraft,
  SiteManagerRepository,
} from '../repositories/siteManagerRepo';
import type { Member, Site, SiteStatus, StoreData } from '../types/models';
import { formatCurrency } from '../utils/date';
import {
  activeRecords,
  canManageSites,
  getAssignedSiteIds,
  getVisibleExpenses,
  getVisibleSites,
} from '../utils/rbac';
import { getSiteActiveWorkers, getSiteAssignedHeadIds } from '../utils/selectors';

interface SitesViewProps {
  currentUser: Member;
  data: StoreData;
  repo: SiteManagerRepository;
  onDataChanged: () => void;
  onViewSiteBills: (siteId: string) => void;
}

export const SitesView: React.FC<SitesViewProps> = ({
  currentUser,
  data,
  repo,
  onDataChanged,
  onViewSiteBills,
}) => {
  const [subView, setSubView] = useState<'sites' | 'heads'>('sites');
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | SiteStatus>('all');
  const [error, setError] = useState<string | null>(null);
  const [modalError, setModalError] = useState<string | null>(null);

  // Add/Edit Site + Site Heads Modal state
  const [siteModalOpen, setSiteModalOpen] = useState(false);
  const [editingSite, setEditingSite] = useState<Site | null>(null);
  const [name, setName] = useState('');
  const [location, setLocation] = useState('');
  const [status, setStatus] = useState<SiteStatus>('active');
  const [notes, setNotes] = useState('');
  const [selectedHeadIds, setSelectedHeadIds] = useState<string[]>([]);
  const [newHeads, setNewHeads] = useState<NewSiteHeadDraft[]>([]);

  // Inline Site Head draft inputs inside Add/Edit Site modal
  const [draftName, setDraftName] = useState('');
  const [draftPhone, setDraftPhone] = useState('');
  const [draftPassword, setDraftPassword] = useState('');
  const [draftResetPass, setDraftResetPass] = useState(false);

  // Edit Site Head Modal (from Site Heads tab)
  const [headModalOpen, setHeadModalOpen] = useState(false);
  const [editingHead, setEditingHead] = useState<Member | null>(null);
  const [headName, setHeadName] = useState('');
  const [headPhone, setHeadPhone] = useState('');
  const [headPassword, setHeadPassword] = useState('');
  const [headActive, setHeadActive] = useState(true);
  const [headSiteIds, setHeadSiteIds] = useState<string[]>([]);

  const isOwner = canManageSites(currentUser);
  const visibleSites = getVisibleSites(currentUser, data.sites, data.site_assignments);
  const visibleExpenses = getVisibleExpenses(currentUser, data.expenses, data.site_assignments);

  const allActiveMembers = activeRecords(data.members);
  const siteHeadsList = allActiveMembers.filter((m) => m.role === 'site_head');
  const activeSiteHeads = siteHeadsList.filter((m) => m.active);
  const membersById: Record<string, Member> = {};
  allActiveMembers.forEach((m) => {
    membersById[m.id] = m;
  });

  const sitesById: Record<string, Site> = {};
  activeRecords(data.sites).forEach((s) => {
    sitesById[s.id] = s;
  });

  const filteredSites = visibleSites.filter((s) => {
    if (statusFilter !== 'all' && s.status !== statusFilter) return false;
    if (search.trim()) {
      const q = search.trim().toLowerCase();
      return (
        s.name.toLowerCase().indexOf(q) !== -1 ||
        s.location.toLowerCase().indexOf(q) !== -1
      );
    }
    return true;
  });

  const matchedExistingByPhone = draftPhone.trim()
    ? repo.findMemberByPhone(draftPhone.trim())
    : null;

  const resetInlineHeadDraft = () => {
    setDraftName('');
    setDraftPhone('');
    setDraftPassword('');
    setDraftResetPass(false);
  };

  const openCreateSiteModal = () => {
    setEditingSite(null);
    setName('');
    setLocation('');
    setStatus('active');
    setNotes('');
    setSelectedHeadIds([]);
    setNewHeads([]);
    resetInlineHeadDraft();
    setModalError(null);
    setSiteModalOpen(true);
  };

  const openEditSiteModal = (site: Site) => {
    const currentHeadIds = getSiteAssignedHeadIds(
      site.id,
      data.site_assignments,
      activeSiteHeads
    );
    setEditingSite(site);
    setName(site.name);
    setLocation(site.location);
    setStatus(site.status);
    setNotes(site.notes);
    setSelectedHeadIds(currentHeadIds);
    setNewHeads([]);
    resetInlineHeadDraft();
    setModalError(null);
    setSiteModalOpen(true);
  };

  const toggleHeadSelection = (headId: string) => {
    setSelectedHeadIds((prev) =>
      prev.indexOf(headId) !== -1 ? prev.filter((id) => id !== headId) : [...prev, headId]
    );
  };

  const handleLinkExistingFromPhone = () => {
    if (!matchedExistingByPhone || matchedExistingByPhone.role !== 'site_head') return;
    setModalError(null);
    if (draftResetPass) {
      if (draftPassword.trim().length < 4) {
        setModalError('Enter a new password (at least 4 characters) or uncheck Reset password.');
        return;
      }
      setNewHeads((prev) => {
        const filtered = prev.filter((d) => d.phone.trim() !== matchedExistingByPhone.phone);
        return [
          ...filtered,
          {
            name: draftName.trim() || matchedExistingByPhone.name,
            phone: matchedExistingByPhone.phone,
            password: draftPassword.trim(),
            resetPasswordIfExisting: true,
          },
        ];
      });
    } else if (selectedHeadIds.indexOf(matchedExistingByPhone.id) === -1) {
      setSelectedHeadIds((prev) => [...prev, matchedExistingByPhone.id]);
    }
    resetInlineHeadDraft();
  };

  const handleAddDraftHead = () => {
    setModalError(null);
    const cleanPhone = draftPhone.trim();
    const cleanName = draftName.trim();
    const cleanPass = draftPassword.trim();

    if (cleanPhone.length < 6) {
      setModalError('Enter a valid Site Head phone number (at least 6 digits).');
      return;
    }
    if (matchedExistingByPhone) {
      if (matchedExistingByPhone.role === 'owner') {
        setModalError('This phone belongs to the Owner account (Owner already sees all sites).');
        return;
      }
      handleLinkExistingFromPhone();
      return;
    }
    if (!cleanName) {
      setModalError('Enter Site Head name.');
      return;
    }
    if (cleanPass.length < 4) {
      setModalError('Enter Site Head password (at least 4 characters).');
      return;
    }
    if (newHeads.some((d) => d.phone.trim() === cleanPhone)) {
      setModalError('This phone number is already in the list below.');
      return;
    }

    setNewHeads((prev) => [
      ...prev,
      { name: cleanName, phone: cleanPhone, password: cleanPass },
    ]);
    resetInlineHeadDraft();
  };

  const handleSaveSite = async (e: React.FormEvent) => {
    e.preventDefault();
    setModalError(null);
    try {
      // If user typed a new Site Head in the inline fields without tapping "+ Add", include/validate cleanly if phone is filled
      const finalNewHeads = [...newHeads];
      if (draftPhone.trim() || draftName.trim() || draftPassword.trim()) {
        if (matchedExistingByPhone && matchedExistingByPhone.role === 'site_head' && !draftResetPass) {
          if (selectedHeadIds.indexOf(matchedExistingByPhone.id) === -1) {
            selectedHeadIds.push(matchedExistingByPhone.id);
          }
        } else {
          finalNewHeads.push({
            name: draftName.trim(),
            phone: draftPhone.trim(),
            password: draftPassword.trim(),
            resetPasswordIfExisting: draftResetPass,
          });
        }
      }

      await repo.saveSiteWithHeads(currentUser, {
        siteId: editingSite ? editingSite.id : undefined,
        name,
        location,
        status,
        notes,
        existingHeadIds: selectedHeadIds,
        newHeads: finalNewHeads,
      });
      setSiteModalOpen(false);
      setModalError(null);
      onDataChanged();
    } catch (err) {
      setModalError(err instanceof Error ? err.message : String(err));
    }
  };

  const handleDeleteSite = async (site: Site) => {
    if (!window.confirm(`Remove site "${site.name}" from active sites?`)) return;
    setError(null);
    try {
      await repo.deleteSite(currentUser, site.id);
      onDataChanged();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    }
  };

  // Site Head Directory Modal handlers
  const openCreateHeadModal = () => {
    setEditingHead(null);
    setHeadName('');
    setHeadPhone('');
    setHeadPassword('');
    setHeadActive(true);
    setHeadSiteIds([]);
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

  return (
    <div>
      <div className="page-header">
        <div>
          <h2 className="page-title">
            {isOwner ? 'Sites & Site Heads' : 'Assigned Sites'}
          </h2>
          <p className="page-subtitle">
            {isOwner
              ? 'Add sites, assign Site Heads, or tap any site to inspect its bills'
              : 'Tap any assigned site to view its bills & expenses'}
          </p>
        </div>

        {isOwner && (
          <div className="btn-row">
            {subView === 'sites' ? (
              <button type="button" className="btn btn-primary" onClick={openCreateSiteModal}>
                <Plus size={16} /> Add Site
              </button>
            ) : (
              <button type="button" className="btn btn-primary" onClick={openCreateHeadModal}>
                <UserPlus size={16} /> Add Site Head
              </button>
            )}
          </div>
        )}
      </div>

      {isOwner && (
        <div className="btn-row" style={{ marginBottom: 12 }}>
          <button
            type="button"
            className={`btn btn-sm ${subView === 'sites' ? 'btn-dark' : 'btn-secondary'}`}
            onClick={() => setSubView('sites')}
          >
            <Building2 size={14} /> Construction Sites ({visibleSites.length})
          </button>
          <button
            type="button"
            className={`btn btn-sm ${subView === 'heads' ? 'btn-dark' : 'btn-secondary'}`}
            onClick={() => setSubView('heads')}
          >
            <Shield size={14} /> Site Heads ({siteHeadsList.length})
          </button>
        </div>
      )}

      {error && <div className="alert alert-error">{error}</div>}

      {/* SUBVIEW 1: SITES */}
      {subView === 'sites' && (
        <>
          <div className="filter-bar">
            <input
              type="text"
              className="input"
              placeholder="Search site name or location..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
            <select
              className="select"
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value as 'all' | SiteStatus)}
              aria-label="Filter by site status"
            >
              <option value="all">All Statuses</option>
              <option value="active">Active</option>
              <option value="on_hold">On Hold</option>
              <option value="completed">Completed</option>
            </select>
          </div>

          {filteredSites.length === 0 ? (
            <div className="card empty-state">
              {visibleSites.length === 0
                ? 'No sites assigned yet.'
                : 'No sites match your search filter.'}
            </div>
          ) : (
            <div className="list-grid two-col">
              {filteredSites.map((site) => {
                const headIds = getSiteAssignedHeadIds(
                  site.id,
                  data.site_assignments,
                  activeSiteHeads
                );
                const workerCount = getSiteActiveWorkers(site.id, data.workers).length;
                const siteExpenses = visibleExpenses.filter((e) => e.site_id === site.id);
                const totalAmount = siteExpenses.reduce((sum, e) => sum + e.amount, 0);

                return (
                  <div key={site.id} className="card" style={{ marginBottom: 0 }}>
                    <div
                      style={{ cursor: 'pointer' }}
                      onClick={() => onViewSiteBills(site.id)}
                    >
                      <div
                        style={{
                          display: 'flex',
                          justifyContent: 'space-between',
                          alignItems: 'flex-start',
                          gap: 8,
                          marginBottom: 6,
                        }}
                      >
                        <div>
                          <div
                            style={{
                              fontWeight: 700,
                              fontSize: 16,
                              display: 'flex',
                              alignItems: 'center',
                              gap: 6,
                            }}
                          >
                            <Building2 size={16} color="#4c8c64" />
                            <span>{site.name}</span>
                            <ChevronRight size={15} color="#64748b" />
                          </div>
                          {site.location && (
                            <div
                              className="small muted"
                              style={{ display: 'flex', alignItems: 'center', gap: 4, marginTop: 2 }}
                            >
                              <MapPin size={12} /> {site.location}
                            </div>
                          )}
                        </div>
                        <span className={`badge badge-${site.status}`}>
                          {site.status === 'on_hold' ? 'On Hold' : site.status}
                        </span>
                      </div>

                      {site.notes && (
                        <div className="small" style={{ color: '#475569', marginBottom: 8 }}>
                          {site.notes}
                        </div>
                      )}

                      <div
                        style={{
                          display: 'flex',
                          justifyContent: 'space-between',
                          alignItems: 'center',
                          padding: '8px 10px',
                          backgroundColor: '#f0f7f2',
                          borderRadius: 8,
                          marginBottom: 8,
                        }}
                      >
                        <div>
                          <div className="small muted">Site Expenses ({siteExpenses.length} bills)</div>
                          <div style={{ fontWeight: 700, fontSize: 15 }}>
                            {formatCurrency(totalAmount)}
                          </div>
                        </div>
                        <div style={{ textAlign: 'right' }}>
                          <div className="small muted">Workers</div>
                          <div style={{ fontWeight: 700, fontSize: 15 }}>{workerCount}</div>
                        </div>
                      </div>
                    </div>

                    <div style={{ marginBottom: 10 }}>
                      <div className="small muted" style={{ marginBottom: 4 }}>
                        Assigned Site Heads ({headIds.length}):
                      </div>
                      {headIds.length === 0 ? (
                        <span className="small muted">None assigned</span>
                      ) : (
                        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 5 }}>
                          {headIds.map((hid) => {
                            const h = membersById[hid];
                            return h ? (
                              <span key={hid} className="badge badge-engineer">
                                {h.name} • {h.phone}
                              </span>
                            ) : null;
                          })}
                        </div>
                      )}
                    </div>

                    <div className="btn-row">
                      <button
                        type="button"
                        className="btn btn-primary btn-sm"
                        onClick={() => onViewSiteBills(site.id)}
                      >
                        View Bills
                      </button>
                      {isOwner && (
                        <>
                          <button
                            type="button"
                            className="btn btn-secondary btn-sm"
                            onClick={() => openEditSiteModal(site)}
                          >
                            <Edit3 size={14} /> Edit &amp; Heads
                          </button>
                          <button
                            type="button"
                            className="btn btn-danger btn-sm"
                            onClick={() => handleDeleteSite(site)}
                            aria-label={`Remove ${site.name}`}
                          >
                            <Trash2 size={14} />
                          </button>
                        </>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </>
      )}

      {/* SUBVIEW 2: ALL SITE HEADS (OWNER ONLY) */}
      {isOwner && subView === 'heads' && (
        <div className="list-grid two-col">
          {siteHeadsList.map((head) => {
            const assignedIds = getAssignedSiteIds(head, data.site_assignments);
            return (
              <div key={head.id} className="card" style={{ marginBottom: 0 }}>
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
                    <div style={{ fontWeight: 700, fontSize: 16 }}>{head.name}</div>
                    <div className="small muted">Phone: {head.phone}</div>
                  </div>
                  <div style={{ display: 'flex', gap: 6 }}>
                    <span className="badge badge-engineer">Site Head</span>
                    {!head.active && <span className="badge badge-danger">Inactive</span>}
                  </div>
                </div>

                <div style={{ marginBottom: 10 }}>
                  <div className="small muted" style={{ marginBottom: 4 }}>
                    Assigned Sites ({assignedIds.length}):
                  </div>
                  {assignedIds.length === 0 ? (
                    <span className="small muted">No sites assigned</span>
                  ) : (
                    <div style={{ display: 'flex', flexWrap: 'wrap', gap: 5 }}>
                      {assignedIds.map((sid) => (
                        <span key={sid} className="badge badge-orange">
                          {sitesById[sid] ? sitesById[sid].name : 'Site'}
                        </span>
                      ))}
                    </div>
                  )}
                </div>

                <button
                  type="button"
                  className="btn btn-secondary btn-sm"
                  onClick={() => openEditHeadModal(head)}
                >
                  <Edit3 size={14} /> Edit / Reset Pass / Sites
                </button>
              </div>
            );
          })}
        </div>
      )}

      {/* Add / Edit Site + Site Heads Modal */}
      {siteModalOpen && (
        <div className="modal-backdrop" onClick={() => setSiteModalOpen(false)}>
          <div className="modal-panel" onClick={(e) => e.stopPropagation()}>
            <div className="modal-header">
              <h3 className="modal-title">
                {editingSite ? 'Edit Site & Site Heads' : 'Add Construction Site'}
              </h3>
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                onClick={() => setSiteModalOpen(false)}
              >
                <X size={16} />
              </button>
            </div>

            {modalError && <div className="alert alert-error">{modalError}</div>}

            <form onSubmit={handleSaveSite} className="form-grid">
              <div className="field">
                <label htmlFor="site-name">Site Name *</label>
                <input
                  id="site-name"
                  className="input"
                  required
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="e.g. Lakeview Tower Phase 1"
                />
              </div>

              <div className="form-grid two-col">
                <div className="field">
                  <label htmlFor="site-location">Location</label>
                  <input
                    id="site-location"
                    className="input"
                    value={location}
                    onChange={(e) => setLocation(e.target.value)}
                    placeholder="Area / Plot / City"
                  />
                </div>

                <div className="field">
                  <label htmlFor="site-status">Status</label>
                  <select
                    id="site-status"
                    className="select"
                    value={status}
                    onChange={(e) => setStatus(e.target.value as SiteStatus)}
                  >
                    <option value="active">Active</option>
                    <option value="on_hold">On Hold</option>
                    <option value="completed">Completed</option>
                  </select>
                </div>
              </div>

              <div className="field">
                <label htmlFor="site-notes">Work Scope / Notes</label>
                <textarea
                  id="site-notes"
                  className="textarea"
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder="Optional details..."
                />
              </div>

              <hr className="divider" style={{ margin: '4px 0' }} />

              {/* Select Existing Site Heads (supports 2+ Site Heads per site & 1 Site Head on 2+ sites) */}
              <div>
                <div style={{ fontWeight: 700, fontSize: 14, marginBottom: 6, display: 'flex', alignItems: 'center', gap: 6 }}>
                  <Users size={15} color="#4c8c64" />
                  Assign Existing Site Heads
                </div>
                {activeSiteHeads.length === 0 ? (
                  <div className="small muted">No existing Site Heads yet — add one below.</div>
                ) : (
                  <div className="checkbox-list">
                    {activeSiteHeads.map((head) => {
                      const checked = selectedHeadIds.indexOf(head.id) !== -1;
                      return (
                        <label key={head.id} className="checkbox-row">
                          <input
                            type="checkbox"
                            checked={checked}
                            onChange={() => toggleHeadSelection(head.id)}
                          />
                          <div style={{ flex: 1 }}>
                            <div style={{ fontWeight: 600, fontSize: 14 }}>{head.name}</div>
                            <div className="small muted">Phone: {head.phone}</div>
                          </div>
                        </label>
                      );
                    })}
                  </div>
                )}
              </div>

              {/* Inline Add New Site Head (with Duplicate Phone Detection) */}
              <div
                style={{
                  backgroundColor: '#f0f7f2',
                  border: '1px solid #d5e8da',
                  borderRadius: 10,
                  padding: 12,
                }}
              >
                <div style={{ fontWeight: 700, fontSize: 14, marginBottom: 8 }}>
                  + Add New Site Head (Name, Phone &amp; Password)
                </div>

                <div className="form-grid two-col" style={{ marginBottom: 8 }}>
                  <div className="field">
                    <label htmlFor="draft-head-phone">Phone Number</label>
                    <input
                      id="draft-head-phone"
                      type="tel"
                      inputMode="tel"
                      className="input"
                      placeholder="e.g. 9800000006"
                      value={draftPhone}
                      onChange={(e) => {
                        setDraftPhone(e.target.value);
                        setDraftResetPass(false);
                      }}
                    />
                  </div>
                  <div className="field">
                    <label htmlFor="draft-head-name">Site Head Name</label>
                    <input
                      id="draft-head-name"
                      className="input"
                      placeholder="Full name"
                      value={draftName}
                      onChange={(e) => setDraftName(e.target.value)}
                    />
                  </div>
                </div>

                {matchedExistingByPhone && (
                  <div
                    className={`alert ${
                      matchedExistingByPhone.role === 'owner' ? 'alert-error' : 'alert-info'
                    }`}
                    style={{ marginBottom: 8 }}
                  >
                    {matchedExistingByPhone.role === 'owner' ? (
                      <span>
                        Phone <strong>{matchedExistingByPhone.phone}</strong> belongs to the Owner
                        account ({matchedExistingByPhone.name}), who already has access to all sites.
                      </span>
                    ) : (
                      <div>
                        <div>
                          Existing Site Head found: <strong>{matchedExistingByPhone.name}</strong> (
                          {matchedExistingByPhone.phone}).
                        </div>
                        <label
                          style={{
                            display: 'flex',
                            alignItems: 'center',
                            gap: 6,
                            marginTop: 6,
                            fontSize: 12,
                          }}
                        >
                          <input
                            type="checkbox"
                            checked={draftResetPass}
                            onChange={(e) => setDraftResetPass(e.target.checked)}
                          />
                          Also reset password for {matchedExistingByPhone.name}
                        </label>
                        <button
                          type="button"
                          className="btn btn-primary btn-sm"
                          style={{ marginTop: 8 }}
                          onClick={handleLinkExistingFromPhone}
                        >
                          <Link2 size={14} /> Link {matchedExistingByPhone.name} to this Site
                        </button>
                      </div>
                    )}
                  </div>
                )}

                {(!matchedExistingByPhone ||
                  (matchedExistingByPhone.role === 'site_head' && draftResetPass)) && (
                  <div className="field" style={{ marginBottom: 8 }}>
                    <label htmlFor="draft-head-pass">
                      {matchedExistingByPhone ? 'New Password (min 4 chars)' : 'Login Password (min 4 chars)'}
                    </label>
                    <input
                      id="draft-head-pass"
                      type="text"
                      className="input"
                      placeholder="Set login password"
                      value={draftPassword}
                      onChange={(e) => setDraftPassword(e.target.value)}
                    />
                  </div>
                )}

                {!matchedExistingByPhone && (
                  <button
                    type="button"
                    className="btn btn-secondary btn-sm"
                    onClick={handleAddDraftHead}
                  >
                    <UserPlus size={14} /> Add Site Head to List
                  </button>
                )}

                {newHeads.length > 0 && (
                  <div style={{ marginTop: 10, display: 'flex', flexDirection: 'column', gap: 6 }}>
                    <div className="small muted">Queued to create/update on save:</div>
                    {newHeads.map((nh, idx) => (
                      <div
                        key={nh.phone + idx}
                        style={{
                          display: 'flex',
                          justifyContent: 'space-between',
                          alignItems: 'center',
                          backgroundColor: '#fff',
                          border: '1px solid #cbd5e1',
                          borderRadius: 8,
                          padding: '6px 10px',
                          fontSize: 13,
                        }}
                      >
                        <span>
                          <strong>{nh.name}</strong> • {nh.phone} (Pass: {nh.password})
                        </span>
                        <button
                          type="button"
                          className="btn btn-danger btn-sm"
                          style={{ minHeight: 28, padding: '0 8px' }}
                          onClick={() =>
                            setNewHeads((prev) => prev.filter((_, i) => i !== idx))
                          }
                        >
                          <X size={13} />
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              <div className="btn-row" style={{ justifyContent: 'flex-end' }}>
                <button
                  type="button"
                  className="btn btn-secondary"
                  onClick={() => setSiteModalOpen(false)}
                >
                  Cancel
                </button>
                <button type="submit" className="btn btn-primary">
                  {editingSite ? 'Save Site & Heads' : 'Create Site'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Add / Edit Site Head Modal */}
      {headModalOpen && (
        <div className="modal-backdrop" onClick={() => setHeadModalOpen(false)}>
          <div className="modal-panel" onClick={(e) => e.stopPropagation()}>
            <div className="modal-header">
              <h3 className="modal-title">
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
                <label htmlFor="head-name">Full Name *</label>
                <input
                  id="head-name"
                  className="input"
                  required
                  value={headName}
                  onChange={(e) => setHeadName(e.target.value)}
                />
              </div>

              <div className="field">
                <label htmlFor="head-phone">Phone Number *</label>
                <input
                  id="head-phone"
                  type="tel"
                  inputMode="tel"
                  className="input"
                  required
                  value={headPhone}
                  onChange={(e) => setHeadPhone(e.target.value)}
                />
              </div>

              <div className="field">
                <label htmlFor="head-pass">
                  {editingHead ? 'New Password (leave blank to keep current)' : 'Password *'}
                </label>
                <input
                  id="head-pass"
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
                  Assigned Sites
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
                  {editingHead ? 'Save Changes' : 'Create Site Head'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
