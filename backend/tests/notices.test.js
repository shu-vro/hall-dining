import { describe, it, expect, vi } from 'vitest';
import { createNoticeService } from '../src/modules/notices.js';

describe('notice service', () => {
  const setup = () => {
    const repo = { create: vi.fn(async (n) => ({ id: 1, ...n })), latest: vi.fn().mockResolvedValue([]) };
    const events = { emit: vi.fn() };
    return { repo, events, service: createNoticeService({ repo, events }) };
  };

  it('posts a trimmed notice and announces it', async () => {
    const { events, service } = setup();
    const notice = await service.post(9, { title: ' Feast on Friday ', body: 'Polao and roast. Meal rate +40.' });
    expect(notice).toMatchObject({ title: 'Feast on Friday', postedBy: 9 });
    expect(events.emit).toHaveBeenCalledWith('notice:posted', notice);
  });

  it('rejects an empty title or body', async () => {
    const { repo, service } = setup();
    await expect(service.post(9, { title: '', body: 'x' })).rejects.toMatchObject({ status: 400 });
    await expect(service.post(9, { title: 'x', body: '  ' })).rejects.toMatchObject({ status: 400 });
    expect(repo.create).not.toHaveBeenCalled();
  });

  it('lists the latest notices', async () => {
    const { repo, service } = setup();
    await service.latest();
    expect(repo.latest).toHaveBeenCalledWith(20);
  });
});
