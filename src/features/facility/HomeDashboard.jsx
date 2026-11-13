import RecentJournals from '../journal/components/RecentJournals.jsx';
import { initials } from './facilityHelpers.js';

function DashboardCard({ icon, title, sub, onClick }) {
  return (
    <button type="button" className="dash-card" onClick={onClick}>
      <span className="dash-card-icon">{icon}</span>
      <span className="dash-card-body"><span className="dash-card-title">{title}</span><span className="dash-card-sub">{sub}</span></span>
      <span className="dash-card-arrow">→</span>
    </button>
  );
}

export default function HomeDashboard({ kakak, recentHistory, historyLoading, onPilihJurnal, onPilihFasilitas, onPilihKonselor, onOpenHistory, onEditJournal, onExport, onGantiAkun }) {
  return (
    <div className="account-page dashboard-page">
      <section className="account-card dash-card-wrap">
        <img className="account-brand-logo" src="/genius-homeschooling-logo.png" alt="Genius Homeschooling" />
        <div className="account-eyebrow">Dashboard</div>
        <h1>Halo, {kakak} 👋</h1>
        <p>Pilih pekerjaan yang ingin diselesaikan hari ini.</p>
        <div className="dash-card-list">
          <DashboardCard icon="📓" title="Isi Jurnal Harian" sub="Catat materi, absensi, nilai & catatan siswa" onClick={onPilihJurnal} />
          <DashboardCard icon="🖥️" title="Catat Pemakaian Fasilitas" sub="Pemakaian Interactive Flat Panel (IFP)" onClick={onPilihFasilitas} />
          <DashboardCard icon="📝" title="Isi Laporan Konselor" sub="Khusus guru konselor · evaluasi perilaku dan tindak lanjut siswa" onClick={onPilihKonselor} />
        </div>
        <section className="dashboard-history" aria-labelledby="recent-journal-title">
          <div className="dashboard-section-head"><div><span>Aktivitas terbaru</span><strong id="recent-journal-title">Jurnal terakhir</strong></div><div className="dashboard-section-actions"><button type="button" onClick={onOpenHistory}>Lihat semua</button><button type="button" className="secondary" onClick={onExport}>Laporan</button></div></div>
          <RecentJournals items={recentHistory} loading={historyLoading} onEdit={onEditJournal} limit={5} />
        </section>
        <div className="active-account-card dashboard-account">
          <div className="kakak-av big">{initials(kakak)}</div><div className="active-account-info"><div className="active-account-name">{kakak}</div><div className="active-account-sub">Akun aktif saat ini.</div></div><button type="button" className="mini-change-btn" onClick={onGantiAkun}>Ganti akun</button>
        </div>
      </section>
    </div>
  );
}
