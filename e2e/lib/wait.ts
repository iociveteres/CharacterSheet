// Polling that works in hooks too, unlike expect.poll.

export const sleep = (ms: number) => new Promise(r => setTimeout(r, ms));

/** Retries both the read and the assertion until they pass or the timeout expires. */
export async function eventually<T>(get: () => Promise<T>, assert: (value: T) => void, timeout = 5000): Promise<T> {
    const end = Date.now() + timeout;
    for (; ;) {
        try {
            const value = await get();
            assert(value);
            return value;
        } catch (e) {
            if (Date.now() > end) throw e;
        }
        await sleep(50);
    }
}
