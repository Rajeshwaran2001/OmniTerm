export namespace main {
	
	export class AuditEvent {
	    id: string;
	    team_id: string;
	    account_id: string;
	    action: string;
	    resource_id: string;
	    occurred_at: number;
	
	    static createFrom(source: any = {}) {
	        return new AuditEvent(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.id = source["id"];
	        this.team_id = source["team_id"];
	        this.account_id = source["account_id"];
	        this.action = source["action"];
	        this.resource_id = source["resource_id"];
	        this.occurred_at = source["occurred_at"];
	    }
	}
	export class FileInfo {
	    Name: string;
	    Size: number;
	    IsDir: boolean;
	    Mode: string;
	    ModTime: string;
	
	    static createFrom(source: any = {}) {
	        return new FileInfo(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.Name = source["Name"];
	        this.Size = source["Size"];
	        this.IsDir = source["IsDir"];
	        this.Mode = source["Mode"];
	        this.ModTime = source["ModTime"];
	    }
	}
	export class IdentityKeyPair {
	    pub: string;
	    priv: string;
	
	    static createFrom(source: any = {}) {
	        return new IdentityKeyPair(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.pub = source["pub"];
	        this.priv = source["priv"];
	    }
	}
	export class KeyRecord {
	    id: string;
	    name: string;
	    type: string;
	    pub_key: string;
	    priv_key: string;
	    created_at: string;
	
	    static createFrom(source: any = {}) {
	        return new KeyRecord(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.id = source["id"];
	        this.name = source["name"];
	        this.type = source["type"];
	        this.pub_key = source["pub_key"];
	        this.priv_key = source["priv_key"];
	        this.created_at = source["created_at"];
	    }
	}
	export class ScanResult {
	    ip: string;
	    port: number;
	    open: boolean;
	
	    static createFrom(source: any = {}) {
	        return new ScanResult(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.ip = source["ip"];
	        this.port = source["port"];
	        this.open = source["open"];
	    }
	}
	export class SessionInfo {
	    ConnectionID: string;
	    Hostname: string;
	
	    static createFrom(source: any = {}) {
	        return new SessionInfo(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.ConnectionID = source["ConnectionID"];
	        this.Hostname = source["Hostname"];
	    }
	}
	export class SessionProfile {
	    id: string;
	    name: string;
	    type: string;
	    host: string;
	    port: number;
	    username: string;
	    password?: string;
	    key_id?: string;
	    auth_type?: string;
	    jump_host?: string;
	    folder: string;
	    tags: string[];
	    macros: string[];
	
	    static createFrom(source: any = {}) {
	        return new SessionProfile(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.id = source["id"];
	        this.name = source["name"];
	        this.type = source["type"];
	        this.host = source["host"];
	        this.port = source["port"];
	        this.username = source["username"];
	        this.password = source["password"];
	        this.key_id = source["key_id"];
	        this.auth_type = source["auth_type"];
	        this.jump_host = source["jump_host"];
	        this.folder = source["folder"];
	        this.tags = source["tags"];
	        this.macros = source["macros"];
	    }
	}
	export class SyncStatus {
	    connected: boolean;
	    email: string;
	    server_url: string;
	    last_sync_at: number;
	
	    static createFrom(source: any = {}) {
	        return new SyncStatus(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.connected = source["connected"];
	        this.email = source["email"];
	        this.server_url = source["server_url"];
	        this.last_sync_at = source["last_sync_at"];
	    }
	}
	export class Team {
	    id: string;
	    name: string;
	    owner_id: string;
	    created_at: number;
	
	    static createFrom(source: any = {}) {
	        return new Team(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.id = source["id"];
	        this.name = source["name"];
	        this.owner_id = source["owner_id"];
	        this.created_at = source["created_at"];
	    }
	}
	export class TeamMember {
	    account_id: string;
	    role: string;
	    public_key: string;
	    joined_at: number;
	
	    static createFrom(source: any = {}) {
	        return new TeamMember(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.account_id = source["account_id"];
	        this.role = source["role"];
	        this.public_key = source["public_key"];
	        this.joined_at = source["joined_at"];
	    }
	}
	export class TeamVaultKey {
	    team_vault_id: string;
	
	    static createFrom(source: any = {}) {
	        return new TeamVaultKey(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.team_vault_id = source["team_vault_id"];
	    }
	}
	export class TunnelRecord {
	    id: string;
	    conn_id: string;
	    type: string;
	    local_port: number;
	    remote_host?: string;
	    remote_port?: number;
	
	    static createFrom(source: any = {}) {
	        return new TunnelRecord(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.id = source["id"];
	        this.conn_id = source["conn_id"];
	        this.type = source["type"];
	        this.local_port = source["local_port"];
	        this.remote_host = source["remote_host"];
	        this.remote_port = source["remote_port"];
	    }
	}

}

