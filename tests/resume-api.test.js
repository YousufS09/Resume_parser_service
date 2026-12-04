const request = require('supertest');
const app = require('../src/app');
const path = require('path');
const parseService = require('../src/services/parseService');
const { signToken } = require('../src/services/authService');
const { runMigrations } = require('../src/config/migrate');
const { pool, isTestDatabaseConfigured } = require('../src/config/db');

const samplePdf = path.join(__dirname, 'test-files', 'sample.pdf');

// Needs a dedicated test database: set TEST_DB_URL (see README). Skipped otherwise.
const describeDb = isTestDatabaseConfigured ? describe : describe.skip;

const registerUser = async (email) => {
    const response = await request(app)
        .post('/api/auth/register')
        .send({ email, password: 'correct-horse-battery', fullName: 'Test User' });

    expect(response.statusCode).toBe(201);
    return `Bearer ${response.body.data.token}`;
};

describeDb('Resume API', () => {

    let auth;

    beforeAll(async () => {
        await runMigrations();
    });

    beforeEach(async () => {
        await parseService.clearResumeStore();
        auth = await registerUser('owner@example.com');
    });

    afterAll(async () => {
        await pool.end();
    });

    test('POST /api/parse/resume should upload and parse a resume', async () => {

        const response = await request(app)
            .post('/api/parse/resume')
            .set('Authorization', auth)
            .attach('resume', samplePdf);

        expect(response.statusCode).toBe(200);
        expect(response.body.message).toBe('Resume parsed successfully');
        expect(response.body.data).toHaveProperty('personalInfo');
        expect(response.body.resume).not.toHaveProperty('path');

    });

    test('should upload, parse, list, fetch, download, edit, re-parse, and delete a resume', async () => {

        const uploadResponse = await request(app)
            .post('/api/parse/upload')
            .set('Authorization', auth)
            .attach('resume', samplePdf);

        expect(uploadResponse.statusCode).toBe(201);
        expect(uploadResponse.body.message).toBe('Resume uploaded successfully');

        const uploadedResumeId = uploadResponse.body.data.id;

        const parseResponse = await request(app)
            .post(`/api/parse/resumes/${uploadedResumeId}/parse`)
            .set('Authorization', auth);

        expect(parseResponse.statusCode).toBe(200);
        expect(parseResponse.body.data.id).toBe(uploadedResumeId);
        expect(parseResponse.body.data).toHaveProperty('data');
        expect(parseResponse.body.data.parseInfo).toEqual({ parser: 'rules', candidateStatus: 'new' });

        const listResponse = await request(app).get('/api/parse/resumes').set('Authorization', auth);

        expect(listResponse.statusCode).toBe(200);
        expect(listResponse.body.data).toHaveLength(1);
        expect(listResponse.body.data[0].id).toBe(uploadedResumeId);
        expect(listResponse.body.pagination.total).toBe(1);

        const pagedResponse = await request(app).get('/api/parse/resumes?limit=1&offset=1').set('Authorization', auth);

        expect(pagedResponse.statusCode).toBe(200);
        expect(pagedResponse.body.data).toHaveLength(0);

        const detailResponse = await request(app).get(`/api/parse/resumes/${uploadedResumeId}`).set('Authorization', auth);

        expect(detailResponse.statusCode).toBe(200);
        expect(detailResponse.body.data.id).toBe(uploadedResumeId);

        // The file is served from the database, byte for byte
        const fileResponse = await request(app)
            .get(`/api/parse/resumes/${uploadedResumeId}/file`)
            .set('Authorization', auth)
            .buffer(true)
            .parse((res, callback) => {
                const chunks = [];
                res.on('data', (chunk) => chunks.push(chunk));
                res.on('end', () => callback(null, Buffer.concat(chunks)));
            });

        expect(fileResponse.statusCode).toBe(200);
        expect(fileResponse.headers['content-disposition']).toContain('sample.pdf');
        expect(fileResponse.headers['content-type']).toContain('application/pdf');
        expect(fileResponse.body.equals(require('fs').readFileSync(samplePdf))).toBe(true);

        const editResponse = await request(app)
            .put(`/api/parse/resumes/${uploadedResumeId}`)
            .set('Authorization', auth)
            .send({
                personalInfo: { name: 'Edited Name', email: 'edited@example.com' },
                skills: ['Go', 'Rust', 'Go'],
                experience: [{ company_name: 'New Co', job_title: 'Engineer', start_date: '2022-03-01' }],
                education: [],
                projects: [],
                certifications: [],
            });

        expect(editResponse.statusCode).toBe(200);
        expect(editResponse.body.data.data.personalInfo.name).toBe('Edited Name');
        expect(editResponse.body.data.data.skills).toEqual(['Go', 'Rust']);
        expect(editResponse.body.data.data.experience[0]).toMatchObject({ company_name: 'New Co', start_date: '2022-03-01' });
        expect(editResponse.body.data.data.education).toEqual([]);

        const reparseResponse = await request(app)
            .post(`/api/parse/resumes/${uploadedResumeId}/reparse`)
            .set('Authorization', auth);

        expect(reparseResponse.statusCode).toBe(200);
        expect(reparseResponse.body.data.id).toBe(uploadedResumeId);

        const deleteResponse = await request(app).delete(`/api/parse/resumes/${uploadedResumeId}`).set('Authorization', auth);

        expect(deleteResponse.statusCode).toBe(200);

        const missingResponse = await request(app).get(`/api/parse/resumes/${uploadedResumeId}`).set('Authorization', auth);

        expect(missingResponse.statusCode).toBe(404);

    });

    test('a user cannot see, download, edit, re-parse, or delete another user\'s resume', async () => {

        const uploadResponse = await request(app)
            .post('/api/parse/resume')
            .set('Authorization', auth)
            .attach('resume', samplePdf);
        const resumeId = uploadResponse.body.resume.id;

        const otherAuth = await registerUser('other@example.com');

        const listResponse = await request(app).get('/api/parse/resumes').set('Authorization', otherAuth);
        expect(listResponse.body.data).toHaveLength(0);
        expect(listResponse.body.pagination.total).toBe(0);

        const attempts = [
            request(app).get(`/api/parse/resumes/${resumeId}`),
            request(app).get(`/api/parse/resumes/${resumeId}/file`),
            request(app).put(`/api/parse/resumes/${resumeId}`).send({ personalInfo: { name: 'Hijacked' } }),
            request(app).post(`/api/parse/resumes/${resumeId}/reparse`),
            request(app).delete(`/api/parse/resumes/${resumeId}`),
        ];

        for (const attempt of attempts) {
            const response = await attempt.set('Authorization', otherAuth);
            expect(response.statusCode).toBe(404);
        }

        // The owner's resume is untouched
        const ownerResponse = await request(app).get(`/api/parse/resumes/${resumeId}`).set('Authorization', auth);
        expect(ownerResponse.statusCode).toBe(200);
        expect(ownerResponse.body.data.data.personalInfo.name).not.toBe('Hijacked');

    });

    test('reports when a resume matches a candidate already in the account', async () => {

        const first = await request(app).post('/api/parse/resume').set('Authorization', auth).attach('resume', samplePdf);
        const second = await request(app).post('/api/parse/resume').set('Authorization', auth).attach('resume', samplePdf);

        expect(first.body.resume.data.personalInfo.email).toBeTruthy();
        expect(first.body.resume.parseInfo.candidateStatus).toBe('new');
        expect(second.body.resume.parseInfo.candidateStatus).toBe('existing');
        expect(second.body.resume.candidateId).toBe(first.body.resume.candidateId);

        const reparse = await request(app)
            .post(`/api/parse/resumes/${second.body.resume.id}/reparse`)
            .set('Authorization', auth);
        expect(reparse.body.data.parseInfo.candidateStatus).toBe('same');

    });

    test('edit rejects a missing candidate name with 400', async () => {

        const uploadResponse = await request(app)
            .post('/api/parse/resume')
            .set('Authorization', auth)
            .attach('resume', samplePdf);

        const response = await request(app)
            .put(`/api/parse/resumes/${uploadResponse.body.resume.id}`)
            .set('Authorization', auth)
            .send({ personalInfo: { name: '  ' } });

        expect(response.statusCode).toBe(400);

    });

    test('register, log in, and fetch the current user', async () => {

        const duplicate = await request(app)
            .post('/api/auth/register')
            .send({ email: 'OWNER@example.com', password: 'another-password' });
        expect(duplicate.statusCode).toBe(409);

        const wrongPassword = await request(app)
            .post('/api/auth/login')
            .send({ email: 'owner@example.com', password: 'wrong-password' });
        expect(wrongPassword.statusCode).toBe(401);

        const login = await request(app)
            .post('/api/auth/login')
            .send({ email: ' Owner@Example.com ', password: 'correct-horse-battery' });
        expect(login.statusCode).toBe(200);
        expect(login.body.data.user.email).toBe('owner@example.com');

        const me = await request(app).get('/api/auth/me').set('Authorization', `Bearer ${login.body.data.token}`);
        expect(me.statusCode).toBe(200);
        expect(me.body.data.user).toMatchObject({ email: 'owner@example.com', fullName: 'Test User' });

    });

    test('register rejects short passwords and invalid emails with 400', async () => {

        const shortPassword = await request(app)
            .post('/api/auth/register')
            .send({ email: 'new@example.com', password: 'short' });
        expect(shortPassword.statusCode).toBe(400);

        const badEmail = await request(app)
            .post('/api/auth/register')
            .send({ email: 'not-an-email', password: 'long-enough-password' });
        expect(badEmail.statusCode).toBe(400);

    });

});

describe('Resume API validation (no database needed)', () => {

    // A signed token is enough here: these requests are rejected before any database query
    const auth = `Bearer ${signToken({ id: 1, email: 'validator@example.com' })}`;

    test('rejects requests without a token with 401', async () => {

        const response = await request(app).get('/api/parse/resumes');

        expect(response.statusCode).toBe(401);

    });

    test('rejects forged tokens with 401', async () => {

        const response = await request(app)
            .get('/api/parse/resumes')
            .set('Authorization', 'Bearer not.a.real-token');

        expect(response.statusCode).toBe(401);

    });

    test('rejects unsupported file types with 400', async () => {

        const response = await request(app)
            .post('/api/parse/upload')
            .set('Authorization', auth)
            .attach('resume', Buffer.from('plain text resume'), { filename: 'resume.txt', contentType: 'text/plain' });

        expect(response.statusCode).toBe(400);
        expect(response.body.error.message).toMatch(/Only PDF and DOCX/);

    });

    test('rejects non-numeric resume ids with 400', async () => {

        const response = await request(app).get('/api/parse/resumes/abc').set('Authorization', auth);

        expect(response.statusCode).toBe(400);

    });

});
