// Forum subsections (_prd/forum/subsections): a moderator makes one inside the
// scenarios' section by «+ Subsection», a participant starts a topic in it by
// the section choice of the new topic form and finds both sections in the
// breadcrumbs; another participant sees the subsection unread on the home,
// folds its parent by the arrow and finds it still folded after a reload, then
// unfolded after unfolding and another reload. The moderator then moves the
// topic to an identically named subsection under another parent. Runs on the seeded forum:
// `npm run seed`, which deletes the subsections of earlier runs.
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { Browser } from "playwright-core";
import { launch, Player } from "../../lib/player";
import { expectNoErrors } from "../../lib/table";
import { closeSiteNotice, expectFits, flash, follow, forumSeed, idIn, moderateTopic, openForum, openModItem, openNotifications, openSection, openTopic, setModMode, topicRow, uniqueTitle } from "../../lib/forum";

describe("forum subsections", () => {
    let browser: Browser;
    let moderator: Player;
    let author: Player;
    let reader: Player;
    let parent = 0;
    let child = 0;
    let topic = 0;
    const childName = uniqueTitle("Subsection");

    beforeAll(async () => {
        browser = await launch();
        moderator = await Player.create(browser, "moderator", { role: "moderator" });
        author = await Player.create(browser, "author", { role: "player" });
        reader = await Player.create(browser, "reader", { role: "player2" });
        await closeSiteNotice(moderator, author, reader);
        await setModMode(moderator, true);
        parent = forumSeed().section;
    });

    afterAll(async () => {
        await browser?.close();
    });

    it("lets a moderator add a subsection to a section by «+ Subsection»", async () => {
        const page = moderator.page;
        await openForum(moderator);
        await openModItem(moderator, "/forum/mod/sections");
        await follow(page, page.locator(`#section-${parent} a.forum-new-subsection`));
        expect(await page.locator("#forum-section-parent").inputValue()).toBe(String(parent));
        await page.fill("#forum-section-name", childName);
        await follow(page, page.locator("form.forum-mod-form button[type=submit]"));

        // The list shows it under its parent, indented.
        const row = page.locator("li.forum-subrow").filter({ has: page.getByRole("link", { name: childName, exact: true }) });
        child = Number(/\/forum\/section\/(\d+)/.exec(await row.locator("a.forum-row-title").getAttribute("href") ?? "")?.[1] ?? 0);
        expect(child).toBeGreaterThan(0);
        expect(await row.locator("a.forum-new-subsection").count()).toBe(0);
        expectNoErrors([moderator]);
    });

    it("starts a topic in the subsection by the section choice of the form", async () => {
        const page = author.page;
        await openSection(author, parent);
        // The parent lists its subsection above its own topics.
        expect(await page.locator(`ul.forum-sections a.forum-row-title[href="/forum/section/${child}"]`).count()).toBe(1);
        await follow(page, page.locator("a.forum-new-topic"));
        expect(await page.locator("#forum-topic-section").inputValue()).toBe(String(parent));
        await page.selectOption("#forum-topic-section", String(child));
        await page.fill("#forum-topic-title", uniqueTitle("In a subsection"));
        await page.fill("#forum-topic-body", "A topic of the subsection.");
        await follow(page, page.locator("form.forum-form button.f-primary"));
        topic = idIn(page.url(), "topic");
        expect(topic).toBeGreaterThan(0);

        const crumbs = await page.locator("nav.forum-breadcrumbs a").evaluateAll(links => links.map(a => a.getAttribute("href")));
        expect(crumbs).toEqual(["/forum/", `/forum/section/${parent}`, `/forum/section/${child}`]);
        expectNoErrors([author]);
    });

    it("folds the parent on the home by its arrow and keeps it folded after a reload", async () => {
        const page = reader.page;
        const parentRow = page.locator(`li.forum-parent[data-section="${parent}"]`);
        const childRow = page.locator(`li.forum-subrow[data-parent="${parent}"]`).filter({
            has: page.locator(`a.forum-row-title[href="/forum/section/${child}"]`),
        });
        const arrow = parentRow.locator("form.forum-fold button");
        const fold = async () => {
            await Promise.all([page.waitForResponse(r => r.url().endsWith("/forum/view/fold")), arrow.click()]);
        };

        await openForum(reader);
        expect(await parentRow.getAttribute("class")).not.toContain("folded");
        expect(await childRow.isVisible()).toBe(true);
        expect(await childRow.getAttribute("class")).toContain("unread");
        expect(await arrow.getAttribute("aria-expanded")).toBe("true");

        await fold();
        expect(await parentRow.getAttribute("class")).toContain("folded");
        expect(await childRow.isVisible()).toBe(false);
        expect(await arrow.getAttribute("aria-expanded")).toBe("false");
        // The folded parent names its subsections in a line, the unread one marked.
        const line = parentRow.locator(".forum-subsections");
        expect(await line.isVisible()).toBe(true);
        expect(await line.locator(`a.unread[href="/forum/section/${child}"]`).count()).toBe(1);

        await page.reload();
        expect(await parentRow.getAttribute("class")).toContain("folded");
        expect(await childRow.isVisible()).toBe(false);
        expect(await line.isVisible()).toBe(true);

        await fold();
        expect(await childRow.isVisible()).toBe(true);
        expect(await line.isVisible()).toBe(false);
        await page.reload();
        expect(await parentRow.getAttribute("class")).not.toContain("folded");
        expect(await childRow.isVisible()).toBe(true);
        expect(await line.isVisible()).toBe(false);
        expectNoErrors([reader]);
    });

    it("moves a topic between same-named subsections and keeps its links", async () => {
        const page = moderator.page;
        const newParent = forumSeed().movedTo;
        const form = page.locator("form.forum-mod-form");
        const expectCompact = async () => {
            const { panel, forum } = await form.evaluate(el => ({
                panel: el.getBoundingClientRect().width,
                forum: el.closest("#forum")!.getBoundingClientRect().width,
            }));
            expect(panel).toBeLessThan(forum);
            const desktop = page.viewportSize()!;
            await page.setViewportSize({ ...desktop, width: 375 });
            await expectFits(moderator);
            await page.setViewportSize(desktop);
        };
        const subsectionRow = (id: number) => page.locator("li.forum-subrow").filter({
            has: page.locator(`a.forum-row-title[href="/forum/section/${id}"]`),
        });

        await openForum(moderator);
        await openModItem(moderator, "/forum/mod/sections");
        const parentName = async (id: number) => page.locator(`#section-${id} .forum-row-title`).innerText();
        const originalPath = `${await parentName(parent)} › ${childName}`;
        const destinationPath = `${await parentName(newParent)} › ${childName}`;
        await follow(page, page.locator(`#section-${child} a[href$="/edit"]`));
        await expectCompact();
        await follow(page, form.locator('a[href="/forum/mod/sections"]'));
        await follow(page, page.locator(`#section-${newParent} a.forum-new-subsection`));
        await page.fill("#forum-section-name", childName);
        await follow(page, form.locator("button[type=submit]"));
        const newRow = page.locator(`li.forum-subrow:not(#section-${child})`).filter({
            has: page.getByRole("link", { name: childName, exact: true }),
        });
        const destination = Number((await newRow.locator("a.forum-row-title").getAttribute("href"))?.split("/").at(-1));
        expect(destination).toBeGreaterThan(0);
        expect(destination).not.toBe(child);

        await openSection(moderator, child);
        await openTopic(moderator, topic);
        const topicPath = `/forum/topic/${topic}`;
        const postPath = await page.locator("article.forum-post a.num").first().getAttribute("href");
        expect(postPath).toMatch(/^\/forum\/post\/\d+$/);
        await moderateTopic(moderator, "pin");
        await moderateTopic(moderator, "close");
        await openModItem(moderator, "/mod/move");
        await expectCompact();
        const { leftSpace, rightSpace, headingOffset } = await form.evaluate(el => {
            const panel = el.getBoundingClientRect();
            const forum = el.closest("#forum")!.getBoundingClientRect();
            const heading = el.previousElementSibling!.getBoundingClientRect();
            return { leftSpace: panel.left - forum.left, rightSpace: forum.right - panel.right, headingOffset: heading.left - panel.left };
        });
        expect(leftSpace).toBeCloseTo(rightSpace);
        expect(headingOffset).toBeCloseTo(0);
        expect(await form.locator(".forum-move-source strong").innerText()).toBe(originalPath);
        expect(await page.locator("#forum-mod-section").inputValue()).toBe("");
        expect(await page.locator(`#forum-mod-section option[value="${child}"]`).count()).toBe(0);
        await page.selectOption("#forum-mod-section", { label: destinationPath });
        const reason = `Fits the other parent section (${childName})`;
        await page.fill("#forum-mod-reason", reason);
        await follow(page, form.locator('button[type="submit"]'));
        expect(new URL(page.url()).pathname).toBe(topicPath);
        expect(await flash(moderator)).toContain(destinationPath);
        const crumbs = page.locator("nav.forum-breadcrumbs a");
        expect(await crumbs.evaluateAll(links => links.map(a => a.getAttribute("href")))).toEqual(
            ["/forum/", `/forum/section/${newParent}`, `/forum/section/${destination}`],
        );
        expect(await page.locator(".forum-topic-title-marks .forum-mark").count()).toBe(2);

        await openForum(moderator);
        expect(await subsectionRow(child).locator(".forum-counts").innerText()).toBe("0 topics · 0 posts");
        expect(await subsectionRow(destination).locator(".forum-counts").innerText()).toBe("1 topic · 1 post");
        await openModItem(moderator, "/forum/mod/log");
        const log = page.locator("ul.forum-mod-log li").filter({ hasText: reason });
        expect(await log.innerText()).toContain(`${originalPath} → ${destinationPath}`);
        expect(await log.locator(`a[href="${topicPath}"]`).count()).toBe(1);
        await openSection(moderator, child);
        expect(await topicRow(moderator, topic).count()).toBe(0);
        await openSection(moderator, destination);
        expect(await topicRow(moderator, topic).count()).toBe(1);

        const notifications = await openNotifications(author);
        expect(notifications.some(note => note.href === topicPath && note.text.includes(`was moved to “${destinationPath}”`))).toBe(true);
        await author.page.goto(new URL(postPath!, author.base).href);
        expect(new URL(author.page.url()).pathname).toBe(topicPath);
        expect(await author.page.locator(".forum-post-body").innerText()).toBe("A topic of the subsection.");
        expectNoErrors([moderator, author]);
    });
});
