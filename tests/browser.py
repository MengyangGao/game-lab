"""End-to-end checks for a running static Game Lab instance."""
import os
import re
from pathlib import Path

from playwright.sync_api import expect, sync_playwright

URL = os.environ.get("GAME_LAB_URL", "http://127.0.0.1:8174/")
SCREENSHOTS = os.environ.get("GAME_LAB_SCREENSHOTS")
GAMES = ["mirror", "flood", "crate", "voxel", "mosaic", "echo", "relay"]


def no_overflow(page):
    assert page.evaluate("document.documentElement.scrollWidth <= window.innerWidth")


def screenshots(page, name, target_element=None):
    if SCREENSHOTS:
        target = Path(SCREENSHOTS)
        target.mkdir(parents=True, exist_ok=True)
        path = target / f"{name}.png"
        if target_element is None:
            page.screenshot(path=path, full_page=True)
        else:
            target_element.screenshot(path=path)


with sync_playwright() as playwright:
    browser_type = os.environ.get("GAME_LAB_BROWSER", "chromium")
    browser_options = {}
    if executable := os.environ.get("GAME_LAB_BROWSER_EXECUTABLE"):
        browser_options["executable_path"] = executable
    browser = getattr(playwright, browser_type).launch(**browser_options)
    desktop = browser.new_context(viewport={"width": 1440, "height": 1000})
    page = desktop.new_page()
    errors = []
    page.on("pageerror", lambda error: errors.append(str(error)))
    page.goto(URL)
    expect(page.locator(".card")).to_have_count(7)
    expect(page.locator(".progress-pill")).to_contain_text("0 / 63")
    no_overflow(page)
    assert page.locator(".hero-image").evaluate("(image) => image.complete && image.naturalWidth > 0")
    page.get_by_role("link", name="浏览全部玩法").click()
    expect(page.locator("#collection")).to_be_focused()
    page.evaluate("window.scrollTo(0,0)")
    screenshots(page, "desktop-home")

    for game in GAMES:
        page.goto(f"{URL}#{game}/1")
        expect(page.locator(".level-grid a[aria-current]")).to_have_attribute("href", f"#{game}/1")
        expect(page.locator(".level-grid a")).to_have_count(9)
        expect(page.locator(".stats")).to_contain_text("0 步")
        screenshots(page, f"desktop-{game}", page.locator(".workbench"))
        if game == "mirror":
            expect(page.locator(".beam.fired")).to_be_visible()
            expect(page.locator(".stats")).to_contain_text("0 步")
        page.get_by_role("button", name="玩法提示", exact=True).click()
        expect(page.locator(".feedback")).not_to_be_empty()
        page.get_by_role("button", name="标出位置").click()
        expect(page.locator(".marked").first).to_be_visible()
        page.get_by_role("button", name="执行提示").click()
        expect(page.locator(".stats")).to_contain_text("1 步")
        page.reload()
        expect(page.locator(".stats")).to_contain_text("1 步")
        page.get_by_role("button", name="撤销").click()
        expect(page.locator(".stats")).to_contain_text("0 步")
        for _ in range(16):
            if page.locator(".clear-overlay").count():
                break
            for text in ["玩法提示", "标出位置", "执行提示"]:
                page.get_by_role("button", name=text, exact=True).click()
        expect(page.get_by_text("挑战成功", exact=True)).to_be_visible()
        expect(page.locator(".level-grid a").first).to_have_attribute("aria-label", re.compile(r"1\..*，已完成"))
        page.get_by_role("button", name="重置").click()
        expect(page.locator(".stats")).to_contain_text("0 步")
        no_overflow(page)

    page.goto(f"{URL}#mosaic/2")
    source = page.locator("[data-piece='0']")
    target = page.locator(".jigsaw-picture [data-slot='0']")
    source.drag_to(target)
    expect(page.locator(".stats")).to_contain_text("1 步")
    expect(page.locator(".drag-ghost")).to_have_count(0)
    expect(page.locator(".jigsaw-picture [data-piece='0']")).to_be_visible()
    page.get_by_role("button", name="收回碎片").click()
    expect(page.locator(".stats")).to_contain_text("2 步")
    expect(page.locator(".jigsaw-tray [data-piece='0']")).to_be_visible()
    page.get_by_role("button", name="玩法说明").click()
    expect(page.locator("#help")).to_be_visible()
    page.get_by_role("button", name="关闭玩法说明").click()
    expect(page.locator("#help")).not_to_be_visible()

    page.goto(f"{URL}#mirror/4")
    expect(page.locator(".optical-target")).to_have_count(0)
    page.locator("[data-mirror='0']").click()
    page.locator("[data-rotate='0'][data-direction='1']").click()
    expect(page.locator(".stats")).to_contain_text("1 步")
    expect(page.locator("[data-shift]").first).to_be_visible()
    page.locator("[data-shift]").first.click()
    expect(page.locator(".stats")).to_contain_text("2 步")

    page.goto(f"{URL}#crate/1")
    page.locator("[data-floor='12']").click()
    expect(page.locator("[data-token='player-token']")).to_have_attribute("data-position", "12")
    page.get_by_role("button", name="重置").click()
    for _ in range(12):
        if page.locator("[data-interact]").count():
            break
        for text in ["玩法提示", "标出位置", "执行提示"]:
            page.get_by_role("button", name=text, exact=True).click()
    page.get_by_role("button", name="解救希莉儿").click()
    expect(page.get_by_text("挑战成功", exact=True)).to_be_visible()

    page.goto(f"{URL}#echo/1")
    expect(page.locator("[data-move='wait']")).to_have_count(0)
    expect(page.locator(".panel-yellow").first).to_be_visible()
    for moves in range(1, 7):
        page.keyboard.press("d")
        expect(page.locator(".stats")).to_contain_text(f"{moves} 步")
    expect(page.get_by_text("挑战成功", exact=True)).to_be_visible()
    expect(page.locator("[data-token='player-token']")).to_have_attribute("data-position", "11")

    page.goto(f"{URL}#voxel/1")
    expect(page.locator("[data-cube]")).to_have_count(0)
    inventory = page.locator(".voxel-inventory strong").inner_text()
    page.locator("[data-base='2']").click()
    expect(page.locator("[data-cube]").first).to_be_visible()
    expect(page.locator(".stats")).to_contain_text("0 步")
    page.locator("[data-cube]").first.click()
    expect(page.locator(".stats")).to_contain_text("1 步")
    expect(page.locator(".voxel-inventory strong")).not_to_have_text(inventory)
    yaw = page.locator(".voxel-3d-stage").get_attribute("data-yaw")
    bounds = page.locator(".voxel-3d-stage").bounding_box()
    page.mouse.move(bounds["x"] + bounds["width"] / 2, bounds["y"] + bounds["height"] / 2)
    page.mouse.down()
    page.mouse.move(bounds["x"] + bounds["width"] / 2 + 90, bounds["y"] + bounds["height"] / 2, steps=5)
    page.mouse.up()
    expect(page.locator(".voxel-3d-stage")).not_to_have_attribute("data-yaw", yaw)
    expect(page.locator(".stats")).to_contain_text("1 步")

    page.goto(f"{URL}#flood/1")
    expect(page.locator(".pigment-blocked").first).to_be_visible()
    page.locator("[data-color]").first.focus()
    page.keyboard.press("ArrowRight")
    expect(page.locator("[data-color]").nth(1)).to_be_focused()
    page.locator(".pigment [data-cell='4']").click()
    expect(page.locator(".feedback")).to_contain_text("请先")
    expect(page.locator(".stats")).to_contain_text("0 步")
    selected = page.locator(".pigment [data-cell='4']").get_attribute("class")
    new_color = next(i for i in range(3) if f"c{i}" not in selected)
    page.locator(f"[data-color='{new_color}']").click()
    expect(page.locator(f"[data-color='{new_color}']")).to_have_attribute("aria-pressed", "true")
    page.locator(".pigment [data-cell='4']").click()
    expect(page.locator(".stats")).to_contain_text("1 步")
    expect(page.locator(".pigment [data-cell='4']")).to_have_class(re.compile(f"c{new_color}"))
    page.locator("#difficulty").select_option("2")
    page.get_by_role("button", name="随机", exact=True).click()
    expect(page.locator("h1")).to_contain_text("随机关卡")
    assert "#flood/random/2/" in page.url

    page.get_by_role("button", name="设置").click()
    page.get_by_label("减少动态效果").check()
    page.get_by_label("显示颜色辅助图案").uncheck()
    page.get_by_role("button", name="关闭设置").click()
    page.reload()
    expect(page.locator("html")).to_have_attribute("data-motion", "true")
    expect(page.locator("html")).to_have_attribute("data-symbols", "false")

    expect(page.locator("#offline")).to_have_text("可离线游玩")
    desktop.set_offline(True)
    page.reload()
    expect(page.locator("h1")).to_contain_text("随机关卡")
    page.goto(f"{URL}#echo/4")
    expect(page.locator(".scapegoat-board")).to_be_visible()
    assert not errors, errors
    desktop.close()

    mobile = browser.new_context(viewport={"width": 390, "height": 844}, has_touch=True, is_mobile=browser_type != "firefox")
    phone = mobile.new_page()
    phone.goto(URL)
    expect(phone.locator(".card")).to_have_count(7)
    screenshots(phone, "mobile-home")
    for width in [320, 390, 768]:
        phone.set_viewport_size({"width": width, "height": 844})
        for game in GAMES:
            phone.goto(f"{URL}#{game}/1")
            expect(phone.locator(".board-area")).to_be_visible()
            no_overflow(phone)
    phone.set_viewport_size({"width": 390, "height": 844})
    phone.goto(f"{URL}#mosaic/1")
    phone.locator("[data-piece]").first.tap()
    expect(phone.locator(".stats")).to_contain_text("1 步")
    phone.locator("[data-piece]").first.tap()
    expect(phone.locator(".stats")).to_contain_text("2 步")
    phone.wait_for_timeout(450)
    screenshots(phone, "mobile-mosaic")
    if browser_type == "chromium":
        phone.goto(f"{URL}#mosaic/2")
        picture = phone.locator(".picture")
        picture.scroll_into_view_if_needed()
        points = [phone.locator("[data-piece='0']").bounding_box(), phone.locator(".jigsaw-picture [data-slot='0']").bounding_box()]
        start, end = [(p["x"] + p["width"] / 2, p["y"] + p["height"] / 2) for p in points]
        cdp = mobile.new_cdp_session(phone)
        cdp.send("Input.dispatchTouchEvent", {"type": "touchStart", "touchPoints": [{"x": start[0], "y": start[1]}]})
        for fraction in (.33, .66, 1):
            x = start[0] + fraction * (end[0] - start[0])
            y = start[1] + fraction * (end[1] - start[1])
            cdp.send("Input.dispatchTouchEvent", {"type": "touchMove", "touchPoints": [{"x": x, "y": y}]})
        cdp.send("Input.dispatchTouchEvent", {"type": "touchEnd", "touchPoints": []})
        expect(phone.locator(".stats")).to_contain_text("1 步")
        phone.goto(f"{URL}#voxel/1")
        yaw = phone.locator(".voxel-3d-stage").get_attribute("data-yaw")
        bounds = phone.locator(".voxel-3d-stage").bounding_box()
        x, y = bounds["x"] + bounds["width"] / 2, bounds["y"] + bounds["height"] / 2
        cdp.send("Input.dispatchTouchEvent", {"type": "touchStart", "touchPoints": [{"x": x, "y": y}]})
        for fraction in (.33, .66, 1):
            cdp.send("Input.dispatchTouchEvent", {"type": "touchMove", "touchPoints": [{"x": x + fraction * 80, "y": y}]})
        cdp.send("Input.dispatchTouchEvent", {"type": "touchEnd", "touchPoints": []})
        expect(phone.locator(".voxel-3d-stage")).not_to_have_attribute("data-yaw", yaw)
        expect(phone.locator(".stats")).to_contain_text("0 步")
    for game in ["mirror", "mosaic"]:
        phone.goto(f"{URL}#{game}/2")
        for _ in range(16):
            if phone.locator(".clear-overlay").count():
                break
            for text in ["玩法提示", "标出位置", "执行提示"]:
                phone.get_by_role("button", name=text, exact=True).click()
        expect(phone.get_by_text("挑战成功", exact=True)).to_be_visible()
        no_overflow(phone)
    mobile.close()
    browser.close()
    print("PASS desktop/touch, drag, paint, movement, model rotation, seven games, saving, layout, and offline restart")
