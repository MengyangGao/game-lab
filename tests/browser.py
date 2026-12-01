"""End-to-end checks for a running static Game Lab instance."""
import os
import re
from pathlib import Path

from playwright.sync_api import expect, sync_playwright

URL = os.environ.get("GAME_LAB_URL", "http://127.0.0.1:8174/")
SCREENSHOTS = os.environ.get("GAME_LAB_SCREENSHOTS")
GAMES = ["mirror", "flood", "crate", "voxel", "mosaic", "echo", "relay"]
FULL_GAMES = os.environ.get('GAME_LAB_ACCEPT_GAMES', ','.join(GAMES)).split(',')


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


def visible_face(page, selector, touch=False):
    stage = page.locator(".voxel-3d-stage")
    stage.scroll_into_view_if_needed()
    point = page.evaluate("""selector => {
      for (const face of document.querySelectorAll(selector)) {
        const points = Array.from(face.points);
        const matrix = face.getScreenCTM();
        if (!matrix) continue;
        const center = points.reduce((a, p) => [a[0] + p.x / points.length, a[1] + p.y / points.length], [0,0]);
        for (const [x,y] of [center, ...points.map(p => [(p.x + center[0]) / 2, (p.y + center[1]) / 2])]) {
          const p = new DOMPoint(x,y).matrixTransform(matrix);
          if (document.elementFromPoint(p.x,p.y)?.matches(selector)) return [p.x,p.y];
        }
      }
      return null;
    }""", selector)
    if not point:
        return False
    (page.touchscreen.tap if touch else page.mouse.click)(*point)
    return True


def gesture(page, start, end, cdp=None):
    if cdp is None:
        page.mouse.move(*start)
        page.mouse.down()
        page.mouse.move(*end, steps=6)
        page.mouse.up()
        return
    cdp.send("Input.dispatchTouchEvent", {"type": "touchStart", "touchPoints": [{"x": start[0], "y": start[1]}]})
    for ratio in (.25, .5, .75, 1):
        x, y = [a + (b - a) * ratio for a,b in zip(start,end)]
        cdp.send("Input.dispatchTouchEvent", {"type": "touchMove", "touchPoints": [{"x": x, "y": y}]})
    cdp.send("Input.dispatchTouchEvent", {"type": "touchEnd", "touchPoints": []})


def midpoint(locator):
    locator.scroll_into_view_if_needed()
    bounds = locator.bounding_box()
    return [bounds["x"] + bounds["width"] / 2, bounds["y"] + bounds["height"] / 2]


def solve_by_controls(page, game, level, plan, cdp=None):
    print(f"{'Touch' if cdp is not None else 'Desktop'} {game}/{level}", flush=True)
    page.goto(f"{URL}#{game}/{level}")
    expect(page.locator(".level-grid a[aria-current]")).to_have_attribute("href", f"#{game}/{level}")
    touch = cdp is not None
    if touch:
        page.evaluate("window.scrollTo(0, 0)")

    def press(selector):
        element = page.locator(selector)
        if not touch:
            element.click()
            return
        x, y = midpoint(element)
        expect(element).to_be_in_viewport()
        page.wait_for_function("([selector,x,y]) => document.elementFromPoint(x,y)?.closest(selector)", arg=[selector, x, y])
        page.touchscreen.tap(x, y)

    for cursor, action in enumerate(plan['actions'], 1):
        kind = action["type"]
        if kind == "move":
            press(f"[data-move='{action['direction']}']")
        elif kind == "interact":
            press("[data-interact]")
        elif kind == "rotate":
            press(f"[data-pick-mirror='{action['i']}']")
            press(f"[data-rotate='{action['i']}'][data-direction='{action['direction']}']")
        elif kind == "shift":
            press(f"[data-pick-mirror='{plan['tracks'][action['i']]}']")
            press(f"[data-shift='{action['i']}']")
        elif kind == "toggle":
            press(f"[data-cell='{action['i']}']")
        elif kind == "paint":
            press(f"[data-color='{action['color']}']")
            press(f"[data-cell='{action['i']}']")
        elif kind == "turn":
            press(f"[data-piece='{action['tile']}']")
        elif kind == "place":
            picked = page.locator(f"[data-piece='{action['tile']}']")
            slot = page.locator(f".jigsaw-picture > [data-slot='{action['location']}']")
            gesture(page, midpoint(picked), midpoint(slot), cdp)
        elif kind == "cube":
            target = action["i"]
            placed = False
            for _ in range(8):
                for base in [target - 4, target ^ 1, target ^ 2]:
                    if base >= 0 and visible_face(page, f"[data-base='{base}']", touch):
                        if visible_face(page, f"[data-cube='{target}']", touch):
                            placed = True
                            break
                if placed:
                    break
                x, y = midpoint(page.locator(".voxel-3d-stage"))
                gesture(page, (x - 25, y + 25), (x + 55, y + 39), cdp)
            assert placed, (game, level, cursor, target)
        else:
            raise AssertionError(action)
        expect(page.locator(".stats"), f"{page.url} action {cursor}: {action}").to_contain_text(re.compile(rf"(?<!\d){cursor} 步"))
        expect(page.locator(".workbench")).to_have_attribute("aria-busy", "false")
    if game == "mirror":
        expect(page.locator(".clear-overlay")).to_have_count(0)
        press('.optical-select [data-command="fire"]')
    expect(page.locator(".clear-overlay")).to_be_visible()


def action_plans(page):
    return page.evaluate("""async () => {
        const {campaign} = await import('./campaign.js');
        const sources = {mirror:'mirror', flood:'flood', crate:'crate', voxel:'voxel', mosaic:'mosaic', echo:'echo', relay:'switch'};
        return Object.fromEntries(await Promise.all(Object.entries(sources).map(async ([game,file]) => {
          const engine = await import('./games/' + file + '.js');
          return [game, campaign[game].map(level => ({actions:engine.solve(level,level.initial),tracks:level.tracks?.map(track=>track.mirror)}))];
        })));
    }""")

with sync_playwright() as playwright:
    browser_type = os.environ.get("GAME_LAB_BROWSER", "chromium")
    browser_options = {}
    if executable := os.environ.get("GAME_LAB_BROWSER_EXECUTABLE"):
        browser_options["executable_path"] = executable
    browser = getattr(playwright, browser_type).launch(**browser_options)
    desktop = browser.new_context(viewport={"width": 1440, "height": 1000})
    page = desktop.new_page()
    page.set_default_timeout(7500)
    page.set_default_navigation_timeout(40000)
    errors = []
    page.on("pageerror", lambda error: errors.append(str(error)))
    page.goto(URL)
    expect(page.locator(".card")).to_have_count(7)
    expect(page.locator(".progress-pill")).to_contain_text("0 / 66")
    no_overflow(page)
    assert page.locator(".hero-image").evaluate("(image) => image.complete && image.naturalWidth > 0")
    page.get_by_role("link", name="浏览全部玩法").click()
    expect(page.locator("#collection")).to_be_focused()
    page.evaluate("window.scrollTo(0,0)")
    screenshots(page, "desktop-home")

    for game in GAMES:
        print('Browser interaction:', game, flush=True)
        page.goto(f"{URL}#{game}/1")
        expect(page.locator(".level-grid a[aria-current]")).to_have_attribute("href", f"#{game}/1")
        expect(page.locator(".level-grid a")).to_have_count(12 if game == "relay" else 9)
        expect(page.locator(".stats")).to_contain_text("0 步")
        screenshots(page, f"desktop-{game}", page.locator(".workbench"))
        if game == "mirror":
            expect(page.locator(".beam.fired")).to_have_count(0)
            page.get_by_role("button",name="激发",exact=True).click()
            expect(page.locator(".feedback")).to_contain_text("未能同时击破")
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
            if game == "mirror" and page.get_by_role("button", name="玩法提示", exact=True).is_disabled():
                page.get_by_role("button",name="激发",exact=True).click()
                expect(page.locator(".clear-overlay")).to_be_visible()
                break
            for text in ["玩法提示", "标出位置", "执行提示"]:
                page.get_by_role("button", name=text, exact=True).click()
            expect(page.locator(".workbench")).to_have_attribute("aria-busy","false")
        expect(page.get_by_text(re.compile(r"^挑战成功！?$"))).to_be_visible()
        expect(page.locator(".level-grid a").first).to_have_attribute("aria-label", re.compile(r"1\..*，已完成"))
        page.locator(".controls").get_by_role("button", name="重置").first.click()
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
    page.get_by_role("button", name="重置").first.click()
    for _ in range(12):
        if page.locator("[data-interact]").count():
            break
        for text in ["玩法提示", "标出位置", "执行提示"]:
            page.get_by_role("button", name=text, exact=True).click()
    page.get_by_role("button", name="解救希莉儿").click()
    expect(page.get_by_text(re.compile(r"^挑战成功！?$"))).to_be_visible()

    page.goto(f"{URL}#echo/1")
    expect(page.locator("[data-move='wait']")).to_have_count(0)
    expect(page.locator(".panel-yellow").first).to_be_visible()
    page.keyboard.press("w")
    expect(page.locator(".stats")).to_contain_text("0 步")

    page.goto(f"{URL}#echo/1")
    page.evaluate("() => { for (let i=0;i<5;i++) document.querySelector('[data-move=left]').click(); }")
    expect(page.locator(".clear-overlay")).to_be_visible()
    expect(page.locator(".stats strong").first).to_have_text("5")
    page.get_by_role("button",name="重置").first.click()

    page.goto(f"{URL}#voxel/1")
    expect(page.locator("[data-cube]")).to_have_count(0)
    inventory = page.locator(".voxel-inventory strong").inner_text()
    assert visible_face(page, "[data-base='2']")
    assert visible_face(page, "[data-cube]")
    expect(page.locator(".stats")).to_contain_text("1 步")
    expect(page.locator(".voxel-inventory strong")).not_to_have_text(inventory)
    page.get_by_role("button", name="撤销").click()
    yaw = page.locator(".voxel-3d-stage").get_attribute("data-yaw")
    bounds = page.locator(".voxel-3d-stage").bounding_box()
    page.mouse.move(bounds["x"] + bounds["width"] / 2, bounds["y"] + bounds["height"] / 2)
    page.mouse.down()
    page.mouse.move(bounds["x"] + bounds["width"] / 2 + 90, bounds["y"] + bounds["height"] / 2, steps=5)
    page.mouse.up()
    expect(page.locator(".voxel-3d-stage")).not_to_have_attribute("data-yaw", yaw)
    expect(page.locator(".stats")).to_contain_text("0 步")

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
    plans = None
    if os.environ.get("GAME_LAB_FULL_ACCEPTANCE") == "1":
        desktop.set_offline(False)
        plans = action_plans(page)
        page.evaluate("localStorage.removeItem('game-lab.v1')")
        page.goto(URL)
        page.reload()
        for game in FULL_GAMES:
            for level, actions in enumerate(plans[game], 1):
                solve_by_controls(page, game, level, actions)
            print("Desktop controls:", game, f"{len(plans[game])}/{len(plans[game])}", flush=True)
    desktop.close()

    mobile = browser.new_context(viewport={"width": 390, "height": 844}, has_touch=True, is_mobile=browser_type != "firefox")
    phone = mobile.new_page()
    phone.set_default_timeout(7500)
    phone.set_default_navigation_timeout(40000)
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
    if browser_type == "chromium":
        phone.goto(f"{URL}#voxel/3")
        expect(phone.locator(".level-grid a[aria-current]")).to_have_attribute("href","#voxel/3")
        stage = phone.locator(".voxel-3d-stage")
        stage.scroll_into_view_if_needed()
        point = phone.evaluate("""() => {
          for (const face of document.querySelectorAll('[data-base="1"]')) {
            const box = face.getBoundingClientRect();
            const x = box.x + box.width/2, y = box.y + box.height/2;
            if (document.elementFromPoint(x,y)?.matches('[data-base="1"]')) return {x,y};
          }
          return null;
        }""")
        assert point, "base 1 must have a touchable face"
        cdp.send("Input.dispatchTouchEvent", {"type":"touchStart","touchPoints":[point]})
        cdp.send("Input.dispatchTouchEvent", {"type":"touchCancel","touchPoints":[]})
        expect(phone.locator("[data-cube]")).to_have_count(0)
        assert visible_face(phone,"[data-base='1']",True)
        assert visible_face(phone,"[data-cube='0']",True)
        phone.wait_for_timeout(220)
        expect(phone.locator(".stats strong").first).to_have_text("1")
        assert phone.locator('[data-base="0"][aria-pressed="true"]').count()
        assert phone.locator('[data-cube="2"]').count()

    for game in ["mirror", "mosaic"]:
        phone.goto(f"{URL}#{game}/2")
        for _ in range(16):
            if phone.locator(".clear-overlay").count():
                break
            if game == "mirror" and phone.get_by_role("button", name="玩法提示", exact=True).is_disabled():
                phone.get_by_role("button",name="激发",exact=True).tap()
                expect(phone.locator(".clear-overlay")).to_be_visible()
                break
            for text in ["玩法提示", "标出位置", "执行提示"]:
                phone.get_by_role("button", name=text, exact=True).click()
        expect(phone.get_by_text("挑战成功", exact=True)).to_be_visible()
        no_overflow(phone)
    if plans is not None and browser_type == "chromium":
        phone.evaluate("localStorage.removeItem('game-lab.v1')")
        phone.goto(URL)
        phone.reload()
        cdp = mobile.new_cdp_session(phone)
        for game in FULL_GAMES:
            for level, actions in enumerate(plans[game], 1):
                solve_by_controls(phone, game, level, actions, cdp)
            print("Touch controls:", game, f"{len(plans[game])}/{len(plans[game])}", flush=True)
    mobile.close()
    browser.close()
    print("PASS desktop/touch, drag, paint, movement, model rotation, seven games, saving, layout, and offline restart")
