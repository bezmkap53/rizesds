let state = { provinces: [], districts: [], schools: [], students: [], exams: [] };
let avgChart = null;

const el = id => document.getElementById(id);

function showToast(msg) {
    const t = el('toast');
    t.textContent = msg;
    t.classList.remove('hidden');
    setTimeout(() => t.classList.add('hidden'), 3000);
}

function calcNet(type, correct, wrong) {
    const penalty = type === 'LGS' ? 3 : 4;
    return Number((correct - wrong / penalty).toFixed(2));
}

function setStatus(ok, text) {
    const box = el('dbStatus');
    box.innerHTML = `<span class="dot ${ok ? 'ok' : 'err'}"></span> ${text}`;
}

async function loadAll() {
    try {
        const ok = await DB.checkConnection();
        if (!ok) {
            setStatus(false, 'Bağlantı Hatası');
            showToast('Supabase URL/Key veya tabloları kontrol edin.');
            return;
        }
        state = await DB.getAllData();
        setStatus(true, 'Supabase Canlı');
        renderAll();
    } catch (err) {
        console.error(err);
        setStatus(false, 'Hata');
        showToast('Veri yüklenemedi: ' + err.message);
    }
}

function renderAll() {
    renderKPIs();
    renderChart();
    renderDropdowns();
    renderLocations();
    renderStudents();
    renderExams();
}

function renderKPIs() {
    el('kpiSchools').textContent = state.schools.length;
    el('kpiStudents').textContent = state.students.length;
    el('kpiExams').textContent = state.exams.length;
    const avg = state.exams.length
        ? (state.exams.reduce((s, e) => s + Number(e.net || 0), 0) / state.exams.length).toFixed(2)
        : '0.00';
    el('kpiAvgNet').textContent = avg;
}

function renderChart() {
    const types = ['LGS', 'TYT', 'AYT'];
    const avgs = types.map(t => {
        const list = state.exams.filter(e => e.exam_type === t);
        return list.length ? Number((list.reduce((s, e) => s + Number(e.net), 0) / list.length).toFixed(2)) : 0;
    });

    if (avgChart) avgChart.destroy();
    avgChart = new Chart(el('examAvgChart'), {
        type: 'bar',
        data: {
            labels: types,
            datasets: [{ label: 'Ortalama Net', data: avgs, backgroundColor: ['#2563eb', '#16a34a', '#7c3aed'] }]
        },
        options: { responsive: true, maintainAspectRatio: false }
    });
}

function renderDropdowns() {
    el('districtProvince').innerHTML = '<option value="">İl Seçin</option>' +
        state.provinces.map(p => `<option value="${p.id}">${p.name}</option>`).join('');

    el('schoolDistrict').innerHTML = '<option value="">İlçe Seçin</option>' +
        state.districts.map(d => `<option value="${d.id}">${d.name} (${d.provinces?.name || ''})</option>`).join('');

    el('studentSchool').innerHTML = '<option value="">Okul Seçin</option>' +
        state.schools.map(s => `<option value="${s.id}">${s.name} [${s.code}]</option>`).join('');

    el('examStudent').innerHTML = '<option value="">Öğrenci Seçin</option>' +
        state.students.map(st => `<option value="${st.id}">${st.full_name} (${st.schools?.name || ''})</option>`).join('');
}

function renderLocations() {
    el('provinceList').innerHTML = state.provinces.map(p => `
        <li><span>${p.name}</span><button class="btn btn-danger" onclick="deleteRow('provinces', ${p.id})">Sil</button></li>
    `).join('');

    el('districtList').innerHTML = state.districts.map(d => `
        <li><span>${d.name} <small style="color:#6b7280">(${d.provinces?.name || ''})</small></span>
        <button class="btn btn-danger" onclick="deleteRow('districts', ${d.id})">Sil</button></li>
    `).join('');

    el('schoolList').innerHTML = state.schools.map(s => `
        <li><span>${s.name} <small style="color:#6b7280">[${s.code}] - ${s.districts?.name || ''}</small></span>
        <button class="btn btn-danger" onclick="deleteRow('schools', ${s.id})">Sil</button></li>
    `).join('');
}

function renderStudents() {
    el('studentTableBody').innerHTML = state.students.map(st => `
        <tr>
            <td>${st.student_no}</td>
            <td>${st.full_name}</td>
            <td>${st.grade}</td>
            <td>${st.target_exam}</td>
            <td>${st.schools?.name || '-'}</td>
            <td>${st.schools?.districts?.name || '-'} / ${st.schools?.districts?.provinces?.name || '-'}</td>
            <td><button class="btn btn-danger" onclick="deleteRow('students', ${st.id})">Sil</button></td>
        </tr>
    `).join('');
}

function renderExams() {
    const typeFilter = el('filterExamType').value;
    const rows = state.exams.filter(e => !typeFilter || e.exam_type === typeFilter);
    el('examTableBody').innerHTML = rows.map(e => `
        <tr>
            <td>${e.exam_date}</td>
            <td>${e.students?.full_name || '-'}</td>
            <td>${e.students?.schools?.name || '-'}</td>
            <td>${e.exam_type}</td>
            <td>${e.exam_name}</td>
            <td>${e.total_correct} / ${e.total_wrong} / ${e.total_blank}</td>
            <td><strong>${Number(e.net).toFixed(2)}</strong></td>
            <td>${e.score ? Number(e.score).toFixed(3) : '-'}</td>
            <td><button class="btn btn-danger" onclick="deleteRow('exam_results', ${e.id})">Sil</button></td>
        </tr>
    `).join('');
}

window.deleteRow = async (table, id) => {
    if (!confirm('Bu kaydı silmek istediğinize emin misiniz?')) return;
    try {
        await DB.remove(table, id);
        showToast('Kayıt silindi.');
        await loadAll();
    } catch (err) {
        showToast('Silme hatası: ' + err.message);
    }
};

// Sekme geçişleri
document.querySelectorAll('.nav-btn').forEach(btn => {
    btn.addEventListener('click', () => {
        document.querySelectorAll('.nav-btn').forEach(b => b.classList.remove('active'));
        document.querySelectorAll('.tab-panel').forEach(p => p.classList.remove('active'));
        btn.classList.add('active');
        el('tab-' + btn.dataset.tab).classList.add('active');
        el('pageTitle').textContent = btn.textContent.replace(/^[^\s]+\s/, '');
    });
});

// Form gönderimleri
el('provinceForm').addEventListener('submit', async e => {
    e.preventDefault();
    try {
        await DB.insert('provinces', { name: el('provinceName').value.trim() });
        e.target.reset();
        showToast('İl eklendi.');
        await loadAll();
    } catch (err) { showToast('Hata: ' + err.message); }
});

el('districtForm').addEventListener('submit', async e => {
    e.preventDefault();
    try {
        await DB.insert('districts', {
            province_id: Number(el('districtProvince').value),
            name: el('districtName').value.trim()
        });
        e.target.reset();
        showToast('İlçe eklendi.');
        await loadAll();
    } catch (err) { showToast('Hata: ' + err.message); }
});

el('schoolForm').addEventListener('submit', async e => {
    e.preventDefault();
    try {
        await DB.insert('schools', {
            district_id: Number(el('schoolDistrict').value),
            code: el('schoolCode').value.trim(),
            name: el('schoolName').value.trim(),
            level: el('schoolLevel').value
        });
        e.target.reset();
        showToast('Okul eklendi.');
        await loadAll();
    } catch (err) { showToast('Hata: ' + err.message); }
});

el('studentForm').addEventListener('submit', async e => {
    e.preventDefault();
    try {
        await DB.insert('students', {
            school_id: Number(el('studentSchool').value),
            student_no: el('studentNo').value.trim(),
            full_name: el('studentName').value.trim(),
            grade: el('studentGrade').value.trim(),
            target_exam: el('studentTarget').value
        });
        e.target.reset();
        showToast('Öğrenci kaydedildi.');
        await loadAll();
    } catch (err) { showToast('Hata: ' + err.message); }
});

el('examForm').addEventListener('submit', async e => {
    e.preventDefault();
    const type = el('examType').value;
    const c = Number(el('examCorrect').value);
    const w = Number(el('examWrong').value);
    const b = Number(el('examBlank').value || 0);
    const s = Number(el('examScore').value || 0);
    try {
        await DB.insert('exam_results', {
            student_id: Number(el('examStudent').value),
            exam_type: type,
            exam_name: el('examName').value.trim(),
            exam_date: el('examDate').value,
            total_correct: c,
            total_wrong: w,
            total_blank: b,
            net: calcNet(type, c, w),
            score: s
        });
        e.target.reset();
        showToast('Deneme sonucu kaydedildi.');
        await loadAll();
    } catch (err) { showToast('Hata: ' + err.message); }
});

el('filterExamType').addEventListener('change', renderExams);
el('refreshBtn').addEventListener('click', loadAll);

el('exportCsvBtn').addEventListener('click', () => {
    const header = ['Tarih', 'Ogrenci', 'Okul', 'Sinav', 'Deneme', 'Dogru', 'Yanlis', 'Bos', 'Net', 'Puan'];
    const lines = state.exams.map(e => [
        e.exam_date,
        e.students?.full_name || '',
        e.students?.schools?.name || '',
        e.exam_type,
        e.exam_name,
        e.total_correct,
        e.total_wrong,
        e.total_blank,
        e.net,
        e.score
    ].join(';'));
    const blob = new Blob(['\uFEFF' + [header.join(';'), ...lines].join('\n')], { type: 'text/csv;charset=utf-8;' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = 'deneme_sonuclari.csv';
    a.click();
});

// Başlat
el('examDate').valueAsDate = new Date();
loadAll();
