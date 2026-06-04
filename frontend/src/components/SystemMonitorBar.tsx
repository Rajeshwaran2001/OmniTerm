import { useState, useEffect } from 'react';
import { EventsOn } from '../../wailsjs/runtime/runtime';
import { Cpu, HardDrive, Clock, Activity } from 'lucide-react';
import styles from './SystemMonitorBar.module.css';

export default function SystemMonitorBar({ connID }: { connID: string }): JSX.Element {
  const [cpu, setCpu] = useState(0);
  const [memUsed, setMemUsed] = useState(0);
  const [memTotal, setMemTotal] = useState(0);
  const [disk, setDisk] = useState('0');
  const [uptime, setUptime] = useState(0);

  useEffect(() => {
    const off = EventsOn(`ssh:telemetry:${connID}`, (data: string) => {
      try {
        const stats = JSON.parse(data);
        setCpu(Number(stats.cpu) || 0);
        setMemUsed(stats.mem?.used || 0);
        setMemTotal(stats.mem?.total || 1);
        setDisk(stats.disk);
        setUptime(Number(stats.uptime) || 0);
      } catch (e) {
        console.error('Telemetry parse err:', e);
      }
    });
    return () => off();
  }, [connID]);

  const formatUptime = (seconds: number): string => {
    const d = Math.floor(seconds / (3600 * 24));
    const h = Math.floor((seconds % (3600 * 24)) / 3600);
    const m = Math.floor((seconds % 3600) / 60);
    if (d > 0) return `${d} days ${h} hrs`;
    if (h > 0) return `${h} hours ${m} min`;
    return `${m} minutes`;
  };

  const cpuColor = (perc: number): string => {
    if (perc > 80) return 'var(--danger)';
    if (perc > 50) return 'var(--warning)';
    return 'var(--success)';
  };

  const memPerc = memTotal > 1 ? (memUsed / memTotal) * 100 : 0;

  return (
    <div className={styles.bar}>
      {/* CPU */}
      <div className={styles.section}>
        <Cpu size={14} color={cpuColor(cpu)} aria-hidden="true" />
        <span>CPU: {cpu.toFixed(1)}%</span>
        <div className={styles.track}>
          <div className={styles.fill} style={{ width: `${cpu}%`, backgroundColor: cpuColor(cpu) }} />
        </div>
      </div>

      {/* RAM */}
      <div className={styles.section}>
        <Activity size={14} color="var(--success)" aria-hidden="true" />
        <span>RAM: {(memUsed / 1024).toFixed(2)} GB / {(memTotal / 1024).toFixed(2)} GB</span>
        <div className={styles.track}>
          <div className={styles.fill} style={{ width: `${memPerc}%`, backgroundColor: 'var(--success)' }} />
        </div>
      </div>

      {/* Uptime */}
      <div className={styles.section}>
        <Clock size={14} color="var(--info)" aria-hidden="true" />
        <span>UP: {formatUptime(uptime)}</span>
      </div>

      {/* Disk */}
      <div className={styles.sectionLast}>
        <HardDrive size={14} color="var(--accent)" aria-hidden="true" />
        <span>/: {disk}%</span>
      </div>
    </div>
  );
}
