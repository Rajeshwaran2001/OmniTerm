import { useState, useEffect, useCallback } from 'react';
import { Users, X, UserPlus, Plus } from 'lucide-react';
import { GetTeams, CreateTeam } from '../../../wailsjs/go/main/TeamManager';
import { MemberList } from '../MemberList';
import { AuditLogTable } from '../AuditLogTable';
import { ShareSheet } from '../ShareSheet';
import { useToast } from '../../ui/Toast';
import type { TeamRole } from '../../lib/teamRoles';
import styles from './TeamsSidebar.module.css';

interface TeamEntry {
  id: string;
  name: string;
  ownerID: string;
}

type DetailTab = 'members' | 'audit';

// TeamsSidebar is a self-contained section that renders below the connection
// list in the sidebar. It shows the user's teams and, on selection, opens a
// detail overlay with MemberList + AuditLogTable tabs and an Invite button.
export function TeamsSidebar(): JSX.Element {
  const { addToast } = useToast();
  const [teams, setTeams] = useState<TeamEntry[]>([]);
  const [selectedTeam, setSelectedTeam] = useState<TeamEntry | null>(null);
  const [activeTab, setActiveTab] = useState<DetailTab>('members');
  const [showInvite, setShowInvite] = useState(false);
  const [isCreating, setIsCreating] = useState(false);

  // Actor role: for v0.7 we default to owner for UI purposes — the server
  // enforces the actual role. A follow-up can fetch the real role from the
  // member list response.
  const actorRole: TeamRole = 'owner';

  const loadTeams = useCallback(async (): Promise<void> => {
    try {
      const raw = await GetTeams();
      setTeams(
        (raw ?? []).map((t) => ({ id: t.id, name: t.name, ownerID: t.owner_id })),
      );
    } catch {
      // Sync not configured or server unreachable — sidebar stays empty silently.
    }
  }, []);

  useEffect(() => {
    void loadTeams();
  }, [loadTeams]);

  const handleCreateTeam = async (): Promise<void> => {
    const name = window.prompt('New team name:');
    if (!name?.trim()) return;
    setIsCreating(true);
    try {
      await CreateTeam(name.trim());
      await loadTeams();
    } catch (err: unknown) {
      addToast(String(err), 'error');
    } finally {
      setIsCreating(false);
    }
  };

  if (teams.length === 0 && !isCreating) {
    return (
      <div className={styles.section}>
        <div className={styles.header}>
          <h3 className={styles.sectionTitle}>Teams</h3>
          <button
            className={styles.iconBtn}
            onClick={handleCreateTeam}
            aria-label="Create team"
            title="Create team"
          >
            <Plus size={14} />
          </button>
        </div>
      </div>
    );
  }

  return (
    <>
      <div className={styles.section}>
        <div className={styles.header}>
          <h3 className={styles.sectionTitle}>Teams</h3>
          <button
            className={styles.iconBtn}
            onClick={handleCreateTeam}
            disabled={isCreating}
            aria-label="Create team"
            title="Create team"
          >
            <Plus size={14} />
          </button>
        </div>

        {teams.map((team) => (
          <div
            key={team.id}
            className={`${styles.teamRow}${selectedTeam?.id === team.id ? ` ${styles.active}` : ''}`}
            onClick={() => {
              setSelectedTeam(team);
              setActiveTab('members');
            }}
            role="button"
            tabIndex={0}
            onKeyDown={(e) => e.key === 'Enter' && setSelectedTeam(team)}
            aria-label={`Open team ${team.name}`}
          >
            <Users size={14} aria-hidden="true" />
            <span>{team.name}</span>
          </div>
        ))}
      </div>

      {selectedTeam && (
        <div className={styles.detail} role="region" aria-label={`Team: ${selectedTeam.name}`}>
          {/* Header */}
          <div className={styles.detailHeader}>
            <h2 className={styles.detailTitle}>{selectedTeam.name}</h2>
            <button
              className={styles.iconBtn}
              onClick={() => setShowInvite(true)}
              aria-label="Invite member"
              title="Invite member"
            >
              <UserPlus size={16} />
            </button>
            <button
              className={styles.iconBtn}
              onClick={() => setSelectedTeam(null)}
              aria-label="Close team panel"
            >
              <X size={16} />
            </button>
          </div>

          {/* Tab bar */}
          <div className={styles.tabs} role="tablist">
            <button
              role="tab"
              aria-selected={activeTab === 'members'}
              className={`${styles.tab}${activeTab === 'members' ? ` ${styles.activeTab}` : ''}`}
              onClick={() => setActiveTab('members')}
            >
              Members
            </button>
            <button
              role="tab"
              aria-selected={activeTab === 'audit'}
              className={`${styles.tab}${activeTab === 'audit' ? ` ${styles.activeTab}` : ''}`}
              onClick={() => setActiveTab('audit')}
            >
              Audit log
            </button>
          </div>

          {/* Tab content */}
          <div className={styles.tabContent}>
            {activeTab === 'members' && (
              <MemberList teamID={selectedTeam.id} actorRole={actorRole} />
            )}
            {activeTab === 'audit' && (
              <AuditLogTable teamID={selectedTeam.id} />
            )}
          </div>

          {/* Invite sheet */}
          <ShareSheet
            teamID={selectedTeam.id}
            actorRole={actorRole}
            isOpen={showInvite}
            onClose={() => setShowInvite(false)}
            onInvited={() => setShowInvite(false)}
          />
        </div>
      )}
    </>
  );
}
