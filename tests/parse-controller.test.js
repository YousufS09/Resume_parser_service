const parseController = require('../src/controllers/parseController');
const parseService = require('../src/services/parseService');

jest.mock('../src/services/parseService');

describe('Parse Controller', () => {

    test('should return parsed resume data', async () => {

        const mockResumeData = {
            personalInfo: {
                name: 'John Doe'
            }
        };

        parseService.extractResumeData.mockResolvedValue(mockResumeData);
        parseService.parseAndSaveResume.mockResolvedValue({
            id: 'resume-1',
            data: mockResumeData
        });

        const req = {
            user: { id: 7, email: 'owner@example.com' },
            file: {
                buffer: Buffer.from('%PDF-1.4'),
                mimetype: 'application/pdf',
                originalname: 'sample.pdf',
                size: 123
            }
        };

        const res = {
            status: jest.fn().mockReturnThis(),
            json: jest.fn()
        };

        const next = jest.fn();

        await parseController.parseResume(req, res, next);

        // The service is always scoped to the logged-in user
        expect(parseService.parseAndSaveResume).toHaveBeenCalledWith(req.file, 7);

        expect(res.status).toHaveBeenCalledWith(200);

        expect(res.json).toHaveBeenCalledWith({
            message: 'Resume parsed successfully',
            data: mockResumeData,
            resume: {
                id: 'resume-1',
                data: mockResumeData
            }
        });

    });

});
