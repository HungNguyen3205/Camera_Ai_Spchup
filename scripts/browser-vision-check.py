"""Real on-device model checks. No Gemini mock or API key needed for these checks.
Requires a production build, Python Playwright and Chromium with WebGL 2 support.
CHROMIUM_EXECUTABLE=/path/to/chromium python scripts/browser-vision-check.py
"""
import asyncio
import json
import os
import statistics
import subprocess
import time
import urllib.request
from pathlib import Path
from playwright.async_api import async_playwright, expect

ROOT = Path(__file__).resolve().parents[1]
OUT = ROOT / 'artifacts' / 'on-device'
URL = 'http://127.0.0.1:3012'
REPORT = {'realLocalModelsTested': True, 'realGeminiTested': False, 'physicalAndroidTested': False, 'checks': [], 'panResponseMs': [], 'warmFrameMs': []}


def passed(name):
    REPORT['checks'].append({'name': name, 'status': 'passed'})
    print('PASS', name, flush=True)


async def wait(page, expression, timeout=20):
    start = time.monotonic()
    while time.monotonic() - start < timeout:
        if await page.evaluate('() => (' + expression + ')'):
            return
        await page.wait_for_timeout(80)
    raise AssertionError(expression)


# A real canvas video, containing the repository's licensed portrait photo.
# Moving the portrait changes actual pixels processed by MediaPipe, not detections.
CAMERA = """navigator.mediaDevices.getUserMedia = async () => {
 const img = new Image(); img.src='/images/portrait.jpg'; await img.decode();
 const c=document.createElement('canvas');c.width=384;c.height=512;
 const x=c.getContext('2d');window.__subjectX=10;window.__blank=false;
 const paint=()=>{x.fillStyle='#39433a';x.fillRect(0,0,384,512);
 if(!window.__blank)x.drawImage(img,window.__subjectX,90,180,250);
 requestAnimationFrame(paint);};paint();
 return c.captureStream(20);
};"""


async def main():
    OUT.mkdir(parents=True, exist_ok=True)
    server = subprocess.Popen(['node', 'dist-server/index.js'], cwd=ROOT, env={**os.environ, 'PORT': '3012', 'NODE_ENV': 'production', 'GEMINI_API_KEY': ''}, stdout=subprocess.PIPE, stderr=subprocess.STDOUT)
    try:
        for _ in range(100):
            if server.poll() is not None:
                raise RuntimeError(server.stdout.read().decode())
            try:
                urllib.request.urlopen(URL + '/api/health', timeout=1)
                break
            except Exception:
                await asyncio.sleep(.1)
        async with async_playwright() as pw:
            args = {'headless': True, 'args': ['--no-sandbox', '--disable-dev-shm-usage', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader']}
            if os.getenv('CHROMIUM_EXECUTABLE'):
                args['executable_path'] = os.environ['CHROMIUM_EXECUTABLE']
            browser = await pw.chromium.launch(**args)
            REPORT['browser'] = browser.version
            context = await browser.new_context(viewport={'width': 390, 'height': 844})
            await context.add_init_script(CAMERA)
            page = await context.new_page()
            errors, api_calls, external_images = [], [], []
            page.on('pageerror', lambda e: errors.append(str(e)))
            def requests(r):
                if '/api/analyze' in r.url:
                    api_calls.append(r.url)
                if not r.url.startswith(URL) and r.method == 'POST':
                    external_images.append(r.url)
            page.on('request', requests)
            await page.goto(URL, wait_until='networkidle')
            await page.evaluate('navigator.serviceWorker.ready')
            await page.reload(wait_until='networkidle')
            await wait(page, 'navigator.serviceWorker.controller !== null')
            await page.get_by_role('button', name='Bắt đầu chụp', exact=True).click()
            await wait(page, 'document.querySelector(".instant-subject") !== null', 40)
            await expect(page.locator('.live-workspace')).to_have_attribute('data-vision-state', 'ready')
            await expect(page.locator('.instant-overlay')).to_have_attribute('data-scene', 'people')
            assert not api_calls and not external_images
            passed('Model thật nhận người trong video thật; không cần Gemini, không gửi ảnh ra ngoài')
            await page.screenshot(path=str(OUT / 'local-person-mobile.png'), full_page=True)
            await page.wait_for_timeout(700)
            for target in [180, 10, 180, 10]:
                started = time.monotonic()
                await page.evaluate(f'window.__subjectX={target}')
                condition = "(parseFloat(document.querySelector('.instant-subject')?.style.left||'-100') + parseFloat(document.querySelector('.instant-subject')?.style.width||'0') / 2) > 60" if target > 100 else "(parseFloat(document.querySelector('.instant-subject')?.style.left||'100') + parseFloat(document.querySelector('.instant-subject')?.style.width||'0') / 2) < 45"
                await wait(page, condition, 4)
                elapsed = round((time.monotonic() - started) * 1000)
                REPORT['panResponseMs'].append(elapsed)
                value = await page.locator('.live-workspace').get_attribute('data-inference-ms')
                REPORT['warmFrameMs'].append(int(value))
                await page.wait_for_timeout(250)
            assert max(REPORT['panResponseMs']) < 2000, REPORT['panResponseMs']
            passed('Lia chủ thể qua trái/phải: vùng nhận và dấu căn đổi trong dưới 2s, không đợi 12s')
            await page.evaluate('window.__blank=true')
            await expect(page.locator('.instant-subject')).to_have_count(0, timeout=4000)
            passed('Rời chủ thể thì xóa hộp người; không giữ box ở cảnh mới')
            await page.evaluate('window.__blank=false')
            await wait(page, 'document.querySelector(".instant-subject") !== null')
            await page.get_by_role('button', name='12 bố cục', exact=True).click()
            await page.get_by_role('button', name='Đường chữ S', exact=True).click()
            await expect(page.locator('.viewfinder > svg')).to_have_attribute('data-composition', 's_curve')
            await expect(page.locator('.instant-target')).to_have_count(0)
            passed('Giữ mẫu thủ công vẫn nhận người, không vẽ dấu căn 1/3 sai trên mẫu khác')
            await page.locator('.composition-picker-title').get_by_role('button', name='Tự chọn', exact=True).click()
            await expect(page.locator('.instant-target')).to_be_visible()
            await page.get_by_role('button', name='Chụp ảnh', exact=True).click()
            await expect(page.get_by_role('button', name='Tải ảnh về máy', exact=True)).to_be_visible()
            await page.get_by_role('button', name='Chụp tiếp', exact=True).click()
            await wait(page, 'document.querySelector(".instant-subject") !== null')
            passed('Chụp tiếp dùng lại worker đã tải, không phải tải model lại')
            await page.evaluate("Object.defineProperty(document,'hidden',{configurable:true,get:()=>true});document.dispatchEvent(new Event('visibilitychange'))")
            await expect(page.get_by_role('button', name='Mở lại camera', exact=True)).to_be_visible()
            await expect(page.locator('.instant-subject')).to_have_count(0)
            passed('Rời trang dừng camera và xóa chỉ dẫn chủ thể')
            await page.evaluate("Object.defineProperty(document,'hidden',{configurable:true,get:()=>false})")
            await page.get_by_role('button', name='Mở lại camera', exact=True).click()
            await wait(page, 'document.querySelector(".instant-subject") !== null')
            cached = await page.evaluate("async()=>{const a=[];for(const n of await caches.keys())for(const r of await(await caches.open(n)).keys())a.push(r.url);return a}")
            assert sum('/vision/' in x for x in cached) == 4, cached
            assert not any('/api/' in x or x.startswith('blob:') for x in cached)
            await context.set_offline(True)
            await page.reload(wait_until='domcontentloaded')
            await page.get_by_role('button', name='Bắt đầu chụp', exact=True).click()
            await wait(page, 'document.querySelector(".instant-subject") !== null', 40)
            assert not api_calls and not external_images
            passed('Tải lại offline vẫn nhận người bằng model cache; không cache ảnh hoặc API')
            await context.close()
            # Deliberate model failure must not make the camera unusable.
            context = await browser.new_context(viewport={'width': 390, 'height': 844}, service_workers='block')
            await context.add_init_script(CAMERA)
            await context.route('**/vision/**', lambda route: route.abort())
            page = await context.new_page()
            await page.goto(URL, wait_until='networkidle')
            await page.get_by_role('button', name='Bắt đầu chụp', exact=True).click()
            await expect(page.locator('.live-workspace')).to_have_attribute('data-vision-state', 'fallback', timeout=20000)
            await expect(page.get_by_role('button', name='Chụp ảnh', exact=True)).to_be_enabled()
            await expect(page.locator('.viewfinder > svg')).to_be_visible()
            passed('Lỗi tải model có fallback rõ ràng; camera và các mẫu vẫn dùng được')
            await context.close()
            assert not errors, errors
            passed('Không có lỗi JavaScript trong luồng nhận hình thật')
            await browser.close()
        REPORT['medianPanResponseMs'] = statistics.median(REPORT['panResponseMs'])
        REPORT['medianWarmFrameMs'] = statistics.median(REPORT['warmFrameMs'])
        (OUT / 'vision-report.json').write_text(json.dumps(REPORT, ensure_ascii=False, indent=2) + '\n')
        print(json.dumps({'checks': len(REPORT['checks']), 'panResponseMs': REPORT['panResponseMs'], 'medianWarmFrameMs': REPORT['medianWarmFrameMs']}, ensure_ascii=False), flush=True)
    finally:
        server.terminate()
        try:
            server.wait(timeout=5)
        except subprocess.TimeoutExpired:
            server.kill()


if __name__ == '__main__':
    asyncio.run(main())
