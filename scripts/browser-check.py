"""Kiểm thử Chromium: camera giả lập và phản hồi AI mock; không tiêu quota.
pip install playwright pillow
python -m playwright install chromium
CHROMIUM_EXECUTABLE=/path/to/chromium python scripts/browser-check.py
"""
import asyncio,json,os,subprocess,time,urllib.request
from pathlib import Path
from PIL import Image
from playwright.async_api import async_playwright,expect
ROOT=Path(__file__).resolve().parents[1]
OUT=ROOT/'artifacts'
URL='http://127.0.0.1:3012'
REPORT={'browser':'','realGeminiTested':False,'physicalAndroidTested':False,'checks':[]}
def passed(name):
 REPORT['checks'].append({'name':name,'status':'passed'})
 print('PASS',name,flush=True)
async def wait(page,expression):
 deadline=time.monotonic()+15
 while time.monotonic()<deadline:
  if await page.evaluate('() => ('+expression+')'):return
  await page.wait_for_timeout(100)
 raise AssertionError(expression)
async def load(page):
 await page.goto(URL,wait_until='networkidle')
 await page.evaluate('document.fonts.ready')
async def no_overflow(page):return await page.evaluate('document.documentElement.scrollWidth <= innerWidth+1')
async def upload(page):
 await page.locator('input[type=file]').set_input_files(str(ROOT/'public/images/mountain.jpg'))
 await expect(page.locator('.source-image')).to_be_visible()
async def mock(route):
 data=route.request.post_data_json
 await route.fulfill(status=200,content_type='application/json',body=json.dumps({'frameId':data['frameId'],'analyzedAt':'2026-12-18T05:00:00.000Z','analysis':{'status':'ok','sceneMatch':True,'summary':'Dãy núi nổi bật, có thể cân lại phần trời.','assessment':'improve','primaryTip':{'actor':'photographer','action':'none','instruction':'Thử giảm phần trời, giữ dãy núi làm điểm nhấn.','reason':'Tiền cảnh và dãy núi sẽ kết nối rõ hơn.'},'extraTips':['Giữ một ít cây ở tiền cảnh để tạo chiều sâu.'],'overlay':{'type':'horizon','x':.5,'y':.38}}},ensure_ascii=False))
async def main():
 OUT.mkdir(exist_ok=True)
 server=subprocess.Popen(['node','dist-server/index.js'],cwd=ROOT,env={**os.environ,'PORT':'3012','GEMINI_API_KEY':'','NODE_ENV':'production'},stdout=subprocess.PIPE,stderr=subprocess.STDOUT)
 try:
  for _ in range(100):
   if server.poll() is not None:raise RuntimeError(server.stdout.read().decode())
   try:urllib.request.urlopen(URL+'/api/health',timeout=1);break
   except Exception:await asyncio.sleep(.1)
  else:raise RuntimeError('Server chưa khởi động.')
  async with async_playwright() as pw:
   args={'headless':True,'args':['--no-sandbox','--disable-dev-shm-usage','--disable-gpu','--use-fake-device-for-media-stream','--use-fake-ui-for-media-stream']}
   if os.getenv('CHROMIUM_EXECUTABLE'):args['executable_path']=os.environ['CHROMIUM_EXECUTABLE']
   browser=await pw.chromium.launch(**args);REPORT['browser']=browser.version;errors=[]
   for width,height in [(1440,1000),(320,740),(360,800),(390,844),(412,915),(844,390)]:
    context=await browser.new_context(viewport={'width':width,'height':height},device_scale_factor=1)
    page=await context.new_page();page.on('pageerror',lambda e:errors.append(str(e)))
    await load(page);assert await no_overflow(page)
    await expect(page.get_by_role('button',name='Bắt đầu chụp',exact=True)).to_be_visible()
    if width in [1440,390]:await page.screenshot(path=str(OUT/('home-desktop.png' if width==1440 else 'home-mobile.png')),full_page=True)
    passed(f'Trang đầu {width}×{height} không tràn ngang');await context.close()
   context=await browser.new_context(viewport={'width':390,'height':844},permissions=['camera']);page=await context.new_page();page.on('pageerror',lambda e:errors.append(str(e)))
   await load(page);await page.get_by_role('button',name='Bắt đầu chụp',exact=True).click()
   await wait(page,"document.querySelector('video')?.videoWidth>0 && !document.querySelector('.shutter-button').disabled")
   assert await page.locator('video').evaluate('(v)=>v.srcObject.getAudioTracks().length===0')
   passed('Camera mô phỏng mở được, không xin micro')
   await page.get_by_role('button',name='Đổi camera trước hoặc sau').click()
   await wait(page,"document.querySelector('video')?.videoWidth>0 && document.querySelector('video').classList.contains('mirrored') && !document.querySelector('.shutter-button').disabled")
   passed('Đổi camera trước và lật gương preview')
   await page.evaluate("Object.defineProperty(document,'hidden',{configurable:true,get:()=>true});document.dispatchEvent(new Event('visibilitychange'))")
   await expect(page.get_by_role('button',name='Mở lại camera',exact=True)).to_be_visible()
   assert await page.locator('video').evaluate('(v)=>v.srcObject===null')
   await page.evaluate("Object.defineProperty(document,'hidden',{configurable:true,get:()=>false})")
   await page.get_by_role('button',name='Mở lại camera',exact=True).click()
   await wait(page,"document.querySelector('video')?.videoWidth>0 && !document.querySelector('.shutter-button').disabled")
   passed('Dừng track khi trang ẩn, chủ động mở lại')
   await page.get_by_role('button',name='AI gợi ý',exact=True).click()
   await page.get_by_role('button',name='Đồng ý, phân tích ảnh',exact=True).click()
   await expect(page.locator('.modal[open]').get_by_text('Tính năng AI chưa sẵn sàng.',exact=False)).to_be_visible()
   await page.get_by_role('button',name='Đóng cửa sổ').click()
   assert await page.locator('.shutter-button').is_enabled()
   passed('Thiếu key báo lỗi thật, camera vẫn chụp được')
   await page.get_by_role('button',name='Chụp ảnh',exact=True).click()
   await expect(page.get_by_role('button',name='Tải ảnh về máy',exact=True)).to_be_visible()
   async with page.expect_download() as info:await page.get_by_role('button',name='Tải ảnh về máy',exact=True).click()
   d=await info.value;await d.save_as(str(OUT/'camera-capture.jpg'))
   with Image.open(OUT/'camera-capture.jpg') as im:assert im.format=='JPEG' and abs(im.width/im.height-4/3)<.005
   passed('Chụp và tải JPEG thật đúng tỷ lệ 4:3');await context.close()
   context=await browser.new_context(viewport={'width':390,'height':844})
   await context.add_init_script("localStorage.setItem('goc-dep-consent-v1','yes')")
   page=await context.new_page();page.on('pageerror',lambda e:errors.append(str(e)));calls=[]
   async def capture_mock(route):calls.append(route.request.post_data_json);await asyncio.sleep(.1);await mock(route)
   await page.route('**/api/analyze',capture_mock);await load(page);await upload(page)
   assert len(calls)==0 and await page.locator('video').evaluate('(v)=>v.srcObject===null')
   await page.screenshot(path=str(OUT/'camera-upload-mobile.png'),full_page=True)
   passed('Chọn ảnh không mở camera hoặc tự gọi AI')
   await page.get_by_role('button',name='AI gợi ý',exact=True).click()
   await expect(page.locator('.modal[open]').get_by_text('Thử giảm phần trời, giữ dãy núi làm điểm nhấn.',exact=True)).to_be_visible()
   assert len(calls)==1 and max(calls[0]['width'],calls[0]['height'])<=1024 and len(calls[0]['imageBase64'])<1400000
   b=await page.locator('.modal[open] .analyzed-frame>div').bounding_box();h=await page.locator('.modal[open] .horizon-marker').bounding_box()
   assert abs((h['y']-b['y'])/b['height']-.38)<.02
   passed('AI mock đúng schema, ảnh nén và tọa độ khớp khung')
   await page.get_by_role('button',name='Đóng cửa sổ').click()
   for ratio in ['3:4','9:16','1:1']:
    await page.get_by_role('button',name='Tùy chọn chụp',exact=True).click()
    await page.locator('.ratio-options').get_by_role('button',name=ratio,exact=True).click()
    await page.get_by_role('button',name='Tiếp tục chụp',exact=True).click()
    await expect(page.locator('.mobile-tip')).to_contain_text('Chạm AI gợi ý để bắt đầu')
    await page.evaluate('scrollTo(0,0)');controls=await page.locator('.analyze-button').bounding_box();assert controls['y']+controls['height']<=844
    await page.get_by_role('button',name='Chụp ảnh',exact=True).click()
    async with page.expect_download() as info:await page.get_by_role('button',name='Tải ảnh về máy',exact=True).click()
    d=await info.value;name=OUT/('crop-'+ratio.replace(':','x')+'.jpg');await d.save_as(str(name))
    with Image.open(name) as im:a,b=map(int,ratio.split(':'));assert abs(im.width/im.height-a/b)<.005
    await page.get_by_role('button',name='Chụp tiếp',exact=True).click()
    assert await no_overflow(page)
   passed('Crop 3:4, 9:16, 1:1 đúng ảnh xuất; nút chụp/AI trong tầm nhìn')
   await page.set_viewport_size({'width':844,'height':390});assert await no_overflow(page)
   passed('Camera xoay ngang không tràn');await context.close()
   context=await browser.new_context(viewport={'width':1440,'height':1000});await context.add_init_script("localStorage.setItem('goc-dep-consent-v1','yes')")
   page=await context.new_page();entered=asyncio.Event();release=asyncio.Event()
   async def delayed(route):
    entered.set();await release.wait()
    try:await mock(route)
    except Exception:pass
   await page.route('**/api/analyze',delayed);await load(page);await upload(page)
   await page.get_by_role('button',name='AI gợi ý',exact=True).click();await asyncio.wait_for(entered.wait(),3)
   await page.locator('.workspace-modes').get_by_role('button',name='Người',exact=True).click();release.set();await page.wait_for_timeout(300)
   await expect(page.get_by_text('Thử giảm phần trời, giữ dãy núi làm điểm nhấn.',exact=True)).to_have_count(0)
   await expect(page.locator('.desktop-analysis .analysis-empty')).to_be_visible()
   passed('Bỏ kết quả cũ sau khi đổi chế độ');await context.close()
   context=await browser.new_context(viewport={'width':360,'height':800});await context.add_init_script("navigator.mediaDevices.getUserMedia=()=>Promise.reject(new DOMException('Denied','NotAllowedError'))")
   page=await context.new_page();await load(page);await page.get_by_role('button',name='Bắt đầu chụp',exact=True).click()
   await expect(page.get_by_text('Chưa được cấp quyền camera.',exact=False)).to_be_visible();await expect(page.locator('.camera-placeholder').get_by_role('button',name='Chọn ảnh có sẵn',exact=True)).to_be_visible()
   passed('Từ chối camera vẫn có đường chọn ảnh');await context.close()
   context=await browser.new_context(viewport={'width':390,'height':844});page=await context.new_page();await load(page);await page.evaluate('navigator.serviceWorker.ready');await page.reload(wait_until='networkidle');await wait(page,'navigator.serviceWorker.controller!==null')
   cached=await page.evaluate("async()=>{const urls=[];for(const n of await caches.keys()){for(const r of await(await caches.open(n)).keys())urls.push(r.url)}return urls}")
   assert not any('/api/' in x or x.startswith('blob:') for x in cached)
   await context.set_offline(True);await page.reload(wait_until='domcontentloaded');await expect(page.get_by_text('Đang ngoại tuyến.',exact=False)).to_be_visible();await expect(page.get_by_role('button',name='Bắt đầu chụp',exact=True)).to_be_visible()
   passed('PWA mở lại offline, không cache API/ảnh riêng tư');await context.close()
   assert not errors,errors
   passed('Không có lỗi JavaScript trong các luồng theo dõi');await browser.close()
 finally:
  server.terminate()
  try:server.wait(timeout=5)
  except subprocess.TimeoutExpired:server.kill()
  (OUT/'browser-report.json').write_text(json.dumps(REPORT,ensure_ascii=False,indent=2),encoding='utf-8')
if __name__=='__main__':asyncio.run(main())
