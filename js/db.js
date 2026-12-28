const DB = {
    async checkConnection() {
        const { error } = await window.sb.from('provinces').select('id').limit(1);
        return !error;
    },

    async getAllData() {
        const [provinces, districts, schools, students, exams] = await Promise.all([
            window.sb.from('provinces').select('*').order('name'),
            window.sb.from('districts').select('*, provinces(name)').order('name'),
            window.sb.from('schools').select('*, districts(name, province_id, provinces(name))').order('name'),
            window.sb.from('students').select('*, schools(name, code, districts(name, provinces(name)))').order('full_name'),
            window.sb.from('exam_results').select('*, students(full_name, student_no, schools(name))').order('exam_date', { ascending: false })
        ]);

        const firstErr = [provinces, districts, schools, students, exams].find(r => r.error)?.error;
        if (firstErr) throw firstErr;

        return {
            provinces: provinces.data || [],
            districts: districts.data || [],
            schools: schools.data || [],
            students: students.data || [],
            exams: exams.data || []
        };
    },

    async insert(table, payload) {
        const { data, error } = await window.sb.from(table).insert([payload]).select();
        if (error) throw error;
        return data[0];
    },

    async remove(table, id) {
        const { error } = await window.sb.from(table).delete().eq('id', id);
        if (error) throw error;
    }
};
