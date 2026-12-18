"""Production browser checks; Gemini responses and camera are simulated.

pip install playwright pillow
python -m playwright install chromium
python scripts/browser-check.py
Optional: CHROMIUM_EXECUTABLE=/path/to/chromium
"""
import asyncio
import json
import os
import subprocess
import time
import urllib.request
from pathlib import Path

from PIL import Image
from playwright.async_api import async_playwright, expect

ROOT = Path(__file__).resolve().parents[1]
OUT = ROOT / 'artifacts' / 'realtime'
URL = 'http://127.0.0.1:3012'
REPORT = {'browser': '', 'realGeminiTested': False, 'physicalAndroidTested': False, 'checks': []}


def passed(name):
    REPORT['checks'].append({'name': name, 'status': 'passed'})
    print('PASS', name, flush=True)


async def wait(page, expression, seconds=15):
    deadline = time.monotonic() + seconds
    while time.monotonic() < deadline:
        if await page.evaluate('() => (' + expression + ')'):
            return
        await page.wait_for_timeout(100)
    raise AssertionError(expression)


async def load(page):
    await page.goto(URL, wait_until='networkidle')
    await page.evaluate('document.fonts.ready')


async def no_overflow(page):
    return await page.evaluate('document.documentElement.scrollWidth <= innerWidth + 1')


async def upload(page):
    await page.locator('input[type=file]').set_input_files(str(ROOT / 'public/images/mountain.jpg'))
    await expect(page.locator('.source-image')).to_be_visible()


async def health(route):
    await route.fulfill(json={'status': 'ok', 'aiConfigured': True, 'autoIntervalMs': 12000})


def response(data, kind='s_curve', instruction='Thử để đường cong dẫn mắt vào dãy núi.'):
    return {'frameId': data['frameId'], 'analyzedAt': '2026-12-18T16:00:00.000Z', 'analysis': {
        'status': 'ok', 'sceneMatch': True, 'summary': 'Cảnh đã được nhận tự động.',
        'assessment': 'improve', 'primaryTip': {'actor': 'photographer', 'action': 'none',
        'instruction': instruction, 'reason': 'Tạo điểm nhấn rõ hơn.'}, 'extraTips': [],
        'overlay': None, 'composition': {'kind': kind, 'reason': 'Đường cong trong cảnh dẫn đến điểm nhấn.',
        'alternatives': ['thirds', 'diagonal']}}}


async def start_camera(page):
    await load(page)
    await page.get_by_role('button', name='Bắt đầu chụp', exact=True).click()
    await wait(page, "document.querySelector('video')?.videoWidth > 0 && !document.querySelector('.shutter-button').disabled")


async def main():
    OUT.mkdir(parents=True, exist_ok=True)
    server = subprocess.Popen(['node', 'dist-server/index.js'], cwd=ROOT,
        env={**os.environ, 'PORT': '3012', 'GEMINI_API_KEY': '', 'NODE_ENV': 'production'},
        stdout=subprocess.PIPE, stderr=subprocess.STDOUT)
    try:
        for _ in range(100):
            if server.poll() is not None:
                raise RuntimeError(server.stdout.read().decode())
            try:
                urllib.request.urlopen(URL + '/api/health', timeout=1)
                break
            except Exception:
                await asyncio.sleep(.1)
        else:
            raise RuntimeError('Server did not start')
        async with async_playwright() as pw:
            args = {'headless': True, 'args': ['--no-sandbox', '--disable-dev-shm-usage', '--disable-gpu',
                '--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream']}
            if os.getenv('CHROMIUM_EXECUTABLE'):
                args['executable_path'] = os.environ['CHROMIUM_EXECUTABLE']
            browser = await pw.chromium.launch(**args)
            REPORT['browser'] = browser.version
            errors = []
            for width, height in [(1440, 1000), (320, 740), (360, 800), (390, 844), (412, 915), (844, 390)]:
                context = await browser.new_context(viewport={'width': width, 'height': height})
                page = await context.new_page()
                page.on('pageerror', lambda e: errors.append(str(e)))
                await load(page)
                assert await no_overflow(page)
                await expect(page.locator('.mode-card').get_by_text('Tự động', exact=True)).to_be_visible()
                if width in [1440, 390]:
                    await page.screenshot(path=str(OUT / ('home-desktop.png' if width == 1440 else 'home-mobile.png')), full_page=True)
                passed(f'Trang đầu {width}×{height}: chế độ Tự động và không tràn ngang')
                await context.close()

            context = await browser.new_context(viewport={'width': 390, 'height': 844})
            await context.add_init_script("localStorage.setItem('goc-dep-consent-v1','yes')")
            page = await context.new_page()
            page.on('pageerror', lambda e: errors.append(str(e)))
            calls = []
            async def still_ai(route):
                data = route.request.post_data_json
                calls.append(data)
                await route.fulfill(json=response(data, 'golden_spiral'))
            await page.route('**/api/analyze', still_ai)
            await load(page)
            await upload(page)
            await wait(page, "document.querySelector('.composition-picker') !== null")
            assert not calls
            assert await page.locator('video').evaluate('(v) => v.srcObject === null')
            passed('Chọn ảnh có bố cục ngay, không mở camera hoặc tự gửi ảnh')
            for width, height in [(320, 740), (360, 800), (390, 844)]:
                await page.set_viewport_size({'width': width, 'height': height})
                assert await no_overflow(page)
                box = await page.locator('.analyze-button').bounding_box()
                assert box['y'] + box['height'] <= height, (width, height, box)
            passed('Camera nhỏ 320–390px giữ nút chụp/AI trong màn hình')
            await page.get_by_role('button', name='12 bố cục', exact=True).click()
            await expect(page.locator('.composition-gallery > button')).to_have_count(12)
            await page.screenshot(path=str(OUT / 'composition-gallery.png'), full_page=True)
            pattern_names = [
                ('Quy tắc 1/3', 'thirds'), ('Xoắn ốc vàng', 'golden_spiral'), ('Đường chéo', 'diagonal'),
                ('Kim tự tháp', 'pyramid'), ('Đường chữ S', 's_curve'), ('Đường chữ L', 'l_shape'),
                ('Đường tỏa', 'radial'), ('Khung trong khung', 'frame'), ('Tam giác vàng', 'golden_triangle'),
                ('Đường tròn', 'circle'), ('Chữ nhật vàng', 'golden_rectangle'), ('Đường chữ thập', 'cross'),
            ]
            for index, (name, kind) in enumerate(pattern_names):
                if index:
                    await page.get_by_role('button', name='12 bố cục', exact=True).click()
                await page.get_by_role('button', name=name, exact=True).click()
                await expect(page.locator('.viewfinder > svg')).to_have_attribute('data-composition', kind)
                assert 'NaN' not in await page.locator('.viewfinder > svg').inner_html()
            await page.get_by_role('button', name='12 bố cục', exact=True).click()
            await page.get_by_role('button', name='Đường chữ S', exact=True).click()
            await expect(page.locator('.viewfinder > svg')).to_have_attribute('data-composition', 's_curve')
            await page.get_by_role('button', name='Lật hướng bố cục', exact=True).click()
            await expect(page.locator('.viewfinder > svg > g')).to_have_attribute('transform', 'translate(1000,0) scale(-1,1)')
            passed('12 mẫu có thể chọn và lật hướng trực tiếp trên khung ảnh')
            await page.get_by_role('button', name='Tắt lưới bố cục', exact=True).click()
            await expect(page.locator('.viewfinder > svg')).to_have_count(0)
            await page.get_by_role('button', name='Bật lưới bố cục', exact=True).click()
            await page.locator('.composition-picker-title').get_by_role('button', name='Tự chọn', exact=True).click()
            await page.get_by_role('button', name='AI gợi ý', exact=True).click()
            await expect(page.locator('.modal[open]').get_by_text('Thử để đường cong dẫn mắt vào dãy núi.', exact=True)).to_be_visible()
            assert calls[-1]['mode'] == calls[-1]['preset'] == 'auto'
            assert max(calls[-1]['width'], calls[-1]['height']) <= 1024
            await page.get_by_role('button', name='Đóng cửa sổ').click()
            await expect(page.locator('.viewfinder > svg')).to_have_attribute('data-composition', 'golden_spiral')
            passed('Ảnh tĩnh tự nhận cảnh, dùng bố cục Gemini trả về và nén đúng kích thước')
            for ratio in ['3:4', '4:3', '9:16', '1:1']:
                await page.get_by_role('button', name='Tùy chọn chụp', exact=True).click()
                await page.locator('.ratio-options').get_by_role('button', name=ratio, exact=True).click()
                await page.get_by_role('button', name='Tiếp tục chụp', exact=True).click()
                box = await page.locator('.analyze-button').bounding_box()
                assert box['y'] + box['height'] <= 844, (ratio, box)
                await page.get_by_role('button', name='Chụp ảnh', exact=True).click()
                async with page.expect_download() as info:
                    await page.get_by_role('button', name='Tải ảnh về máy', exact=True).click()
                path = OUT / ('crop-' + ratio.replace(':', 'x') + '.jpg')
                await (await info.value).save_as(str(path))
                with Image.open(path) as im:
                    a, b = map(int, ratio.split(':'))
                    assert im.format == 'JPEG' and abs(im.width / im.height - a / b) < .005
                await page.get_by_role('button', name='Chụp tiếp', exact=True).click()
                assert await no_overflow(page)
            passed('Cả 4 tỷ lệ xuất JPEG đúng crop; nút chụp/AI trong tầm nhìn trên mobile')
            await page.set_viewport_size({'width': 844, 'height': 390})
            assert await no_overflow(page)
            await page.screenshot(path=str(OUT / 'camera-landscape.png'), full_page=True)
            passed('Camera xoay ngang cùng bộ bố cục không tràn')
            await context.close()

            context = await browser.new_context(viewport={'width': 390, 'height': 844}, permissions=['camera'])
            page = await context.new_page()
            page.on('pageerror', lambda e: errors.append(str(e)))
            await start_camera(page)
            assert await page.locator('video').evaluate('(v) => v.srcObject.getAudioTracks().length === 0')
            await expect(page.locator('.viewfinder > svg')).to_be_visible()
            await expect(page.get_by_role('button', name='Bật Gemini bổ sung', exact=True)).to_be_disabled()
            await page.screenshot(path=str(OUT / 'camera-no-key.png'), full_page=True)
            passed('Thiếu key vẫn có camera và bố cục trực tiếp; không xin micro')
            await page.get_by_role('button', name='Đổi camera trước hoặc sau').click()
            await wait(page, "document.querySelector('video')?.videoWidth > 0 && document.querySelector('video').classList.contains('mirrored')")
            await page.evaluate("Object.defineProperty(document,'hidden',{configurable:true,get:()=>true});document.dispatchEvent(new Event('visibilitychange'))")
            await expect(page.get_by_role('button', name='Mở lại camera', exact=True)).to_be_visible()
            assert await page.locator('video').evaluate('(v) => v.srcObject === null')
            await page.evaluate("Object.defineProperty(document,'hidden',{configurable:true,get:()=>false})")
            await page.get_by_role('button', name='Mở lại camera', exact=True).click()
            await wait(page, "document.querySelector('video')?.videoWidth > 0 && !document.querySelector('.shutter-button').disabled")
            passed('Đổi camera, lật gương, rời trang dừng track và mở lại được')
            await context.close()

            # Simulate a new view in both small local scans and exported AI snapshots.
            scene_script = """const draw = CanvasRenderingContext2D.prototype.drawImage;
            CanvasRenderingContext2D.prototype.drawImage = function(...args) {
              draw.apply(this,args);
              if(window.__scene === 2) {
                this.fillStyle='#181818'; this.fillRect(0,0,this.canvas.width,this.canvas.height);
                this.fillStyle='#eeeeee'; this.fillRect(this.canvas.width/2,0,this.canvas.width/2,this.canvas.height);
              }
            };"""
            context = await browser.new_context(viewport={'width': 390, 'height': 844}, permissions=['camera'])
            await context.add_init_script(scene_script + "localStorage.setItem('goc-dep-consent-v1','yes');")
            page = await context.new_page()
            page.on('pageerror', lambda e: errors.append(str(e)))
            await page.route('**/api/health', health)
            live_calls = []
            async def live_ai(route):
                data = route.request.post_data_json
                live_calls.append({'data': data, 'at': time.monotonic()})
                if len(live_calls) == 1:
                    await route.fulfill(json=response(data))
                else:
                    await route.fulfill(status=429, json={'error': {'code': 'AI_QUOTA', 'message': 'Đã chạm hạn mức thử nghiệm.', 'retryAfterSeconds': 65}})
            await page.route('**/api/analyze', live_ai)
            await start_camera(page)
            await page.get_by_role('button', name='Bật Gemini bổ sung', exact=True).click()
            await expect(page.get_by_role('button', name='Đồng ý, bật Gemini bổ sung', exact=True)).to_be_visible()
            await page.wait_for_timeout(1200)
            assert not live_calls
            passed('Đồng ý cũ không thay thế quyền gửi ảnh tự động: chưa đồng ý không gọi API')
            await page.get_by_role('button', name='Đồng ý, bật Gemini bổ sung', exact=True).click()
            await expect(page.locator('.desktop-analysis .cloud-insight')).to_contain_text('Thử để đường cong dẫn mắt vào dãy núi.', timeout=15000)
            assert len(live_calls) == 1
            assert live_calls[0]['data']['mode'] == live_calls[0]['data']['preset'] == 'auto'
            await page.screenshot(path=str(OUT / 'live-ai-mobile.png'), full_page=True)
            await page.wait_for_timeout(1800)
            assert len(live_calls) == 1
            passed('Gemini tùy chọn tự nhận cảnh sau một lần đồng ý, không chặn bố cục tại máy')
            await page.evaluate('window.__scene = 2')
            await expect(page.locator('.cloud-insight')).to_have_count(0, timeout=4000)
            passed('Lia sang cảnh khác tự bỏ gợi ý cũ, trả về bố cục nhanh trên máy')
            deadline = time.monotonic() + 20
            while len(live_calls) < 2 and time.monotonic() < deadline:
                await page.wait_for_timeout(200)
            assert len(live_calls) == 2
            assert live_calls[1]['at'] - live_calls[0]['at'] >= 11.8
            await expect(page.locator('.desktop-analysis .coach-error')).to_contain_text('Đã chạm hạn mức thử nghiệm.')
            await page.wait_for_timeout(1500)
            assert len(live_calls) == 2
            passed('Tự cập nhật cảnh mới đúng nhịp ≥12s, hết quota thì nghỉ thay vì gọi dồn')
            await page.get_by_role('button', name='Gemini bổ sung đang bật', exact=True).click()
            await expect(page.get_by_role('button', name='Bật Gemini bổ sung', exact=True)).to_have_attribute('aria-pressed', 'false')
            assert await page.locator('video').evaluate('(v) => v.srcObject.getVideoTracks()[0].readyState === "live"')
            await page.get_by_role('button', name='Chụp ảnh', exact=True).click()
            await page.get_by_role('button', name='Chụp tiếp', exact=True).click()
            await expect(page.get_by_role('button', name='Bật Gemini bổ sung', exact=True)).to_have_attribute('aria-pressed', 'false')
            passed('Tạm dừng AI vẫn chụp được và giữ trạng thái tạm dừng sau Chụp tiếp')
            await context.close()

            context = await browser.new_context(viewport={'width': 1440, 'height': 1000}, permissions=['camera'])
            await context.add_init_script(scene_script + "localStorage.setItem('goc-dep-live-consent-v1','yes');")
            page = await context.new_page()
            await page.route('**/api/health', health)
            entered, release = asyncio.Event(), asyncio.Event()
            async def delayed(route):
                entered.set()
                await release.wait()
                try:
                    await route.fulfill(json=response(route.request.post_data_json, 'circle', 'Lời khuyên cũ không được hiển thị.'))
                except Exception:
                    pass
            await page.route('**/api/analyze', delayed)
            await start_camera(page)
            await asyncio.wait_for(entered.wait(), 15)
            await page.evaluate('window.__scene = 2')
            await page.wait_for_timeout(1100)
            release.set()
            await page.wait_for_timeout(700)
            await expect(page.get_by_text('Lời khuyên cũ không được hiển thị.', exact=True)).to_have_count(0)
            await expect(page.locator('.viewfinder > svg')).not_to_have_attribute('data-composition', 'circle')
            passed('Phản hồi Gemini trễ của cảnh cũ bị loại, không vẽ lên cảnh mới')
            await context.close()

            context = await browser.new_context(viewport={'width': 360, 'height': 800})
            await context.add_init_script("navigator.mediaDevices.getUserMedia=()=>Promise.reject(new DOMException('Denied','NotAllowedError'))")
            page = await context.new_page()
            await load(page)
            await page.get_by_role('button', name='Bắt đầu chụp', exact=True).click()
            await expect(page.get_by_text('Chưa được cấp quyền camera.', exact=False)).to_be_visible()
            await expect(page.locator('.camera-placeholder').get_by_role('button', name='Chọn ảnh có sẵn', exact=True)).to_be_visible()
            passed('Từ chối camera vẫn có đường chọn ảnh')
            await context.close()

            context = await browser.new_context(viewport={'width': 390, 'height': 844})
            page = await context.new_page()
            await load(page)
            await page.evaluate('navigator.serviceWorker.ready')
            await page.reload(wait_until='networkidle')
            await wait(page, 'navigator.serviceWorker.controller !== null')
            cached = await page.evaluate("async()=>{const a=[];for(const n of await caches.keys())for(const r of await(await caches.open(n)).keys())a.push(r.url);return a}")
            assert not any('/api/' in x or x.startswith('blob:') for x in cached)
            await context.set_offline(True)
            await page.reload(wait_until='domcontentloaded')
            await expect(page.get_by_text('Đang ngoại tuyến.', exact=False)).to_be_visible()
            await expect(page.get_by_role('button', name='Bắt đầu chụp', exact=True)).to_be_visible()
            passed('PWA mở lại offline; không cache API hoặc ảnh riêng tư')
            await context.close()
            assert not errors, errors
            passed('Không có lỗi JavaScript trong các luồng theo dõi')
            await browser.close()
        (OUT / 'browser-report.json').write_text(json.dumps(REPORT, ensure_ascii=False, indent=2) + '\n')
        print(f"DONE {len(REPORT['checks'])} groups", flush=True)
    finally:
        server.terminate()
        try:
            server.wait(timeout=5)
        except subprocess.TimeoutExpired:
            server.kill()


if __name__ == '__main__':
    asyncio.run(main())
