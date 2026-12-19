"""Real MediaPipe model checks for fullscreen subject selection and native zoom.
No Gemini requests. The camera track is simulated with real image pixels.
"""
import asyncio,base64,hashlib,io,json,os,shutil,subprocess,time,urllib.request
from pathlib import Path
from PIL import Image,ImageChops,ImageStat
from playwright.async_api import async_playwright,expect
ROOT=Path(__file__).resolve().parents[1]
OUT=ROOT/'artifacts'/'fullscreen-models'
URL='http://127.0.0.1:3012'
OBJECT_URL='https://storage.googleapis.com/mediapipe-tasks/object_detector/cat_and_dog.jpg'
OBJECT_SHA='cfa90c34bb93021165e48bd22cfc20dbbb0440ff638a54878939bf30d362e824'
REPORT={'realLocalModelsTested':True,'realGeminiTested':False,'physicalAndroidTested':False,'nativeZoomHardwareTested':False,'checks':[],'panResponseMs':[],'objectFixture':OBJECT_URL}
def passed(name):REPORT['checks'].append({'name':name,'status':'passed'});print('PASS',name,flush=True)
async def wait(p,expression,timeout=30):
 end=time.monotonic()+timeout
 while time.monotonic()<end:
  if await p.evaluate('()=>('+expression+')'):return
  await p.wait_for_timeout(80)
 raise AssertionError(expression)
async def main():
 OUT.mkdir(parents=True,exist_ok=True)
 fixture=OUT/'cat-and-dog.jpg'
 if not fixture.exists() or hashlib.sha256(fixture.read_bytes()).hexdigest()!=OBJECT_SHA:
  with urllib.request.urlopen(OBJECT_URL,timeout=30) as r:data=r.read()
  assert hashlib.sha256(data).hexdigest()==OBJECT_SHA;fixture.write_bytes(data)
 temp_image=ROOT/'dist/images/test-object.jpg';shutil.copyfile(fixture,temp_image)
 server=subprocess.Popen(['node','dist-server/index.js'],cwd=ROOT,env={**os.environ,'PORT':'3012','NODE_ENV':'production','GEMINI_API_KEY':''},stdout=subprocess.PIPE,stderr=subprocess.STDOUT)
 try:
  for _ in range(100):
   try:urllib.request.urlopen(URL+'/api/health',timeout=1);break
   except Exception:await asyncio.sleep(.1)
  async with async_playwright() as pw:
   args={'headless':True,'args':['--no-sandbox','--disable-dev-shm-usage','--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader']}
   if os.getenv('CHROMIUM_EXECUTABLE'):args['executable_path']=os.environ['CHROMIUM_EXECUTABLE']
   browser=await pw.chromium.launch(**args);REPORT['browser']=browser.version
   c=await browser.new_context(viewport={'width':390,'height':844});await c.add_init_script((ROOT/'scripts/browser-fixtures.js').read_text())
   p=await c.new_page();errors=[];posts=[];p.on('pageerror',lambda e:errors.append(str(e)));c.on('request',lambda r:posts.append(r.url) if r.method=='POST' else None)
   await p.goto(URL,wait_until='networkidle')
   await wait(p,"document.querySelector('.selected-subject')?.dataset.kind==='person'",45)
   await expect(p.locator('.camera-app')).to_have_attribute('data-vision-state','ready')
   assert not posts
   passed('Camera full dùng model thật nhận người, không cần key/Gemini và không gửi ảnh')
   await p.screenshot(path=str(OUT/'person-fullscreen.png'),full_page=True)
   for x in [160,80,150,90]:
    start=time.monotonic();await p.evaluate(f'window.__subjectX={x}')
    expected='>55' if x>=150 else '<55'
    await wait(p,"(parseFloat(document.querySelector('.selected-subject')?.style.left||'0')+parseFloat(document.querySelector('.selected-subject')?.style.width||'0')/2)"+expected,6)
    REPORT['panResponseMs'].append(round((time.monotonic()-start)*1000));await p.wait_for_timeout(250)
   passed('Lia chủ thể: vùng nhận và dấu căn cập nhật theo model thật')
   await p.evaluate('window.__groupScene=true')
   await wait(p,"document.querySelector('.camera-app')?.dataset.selectedKind==='group'",20)
   await expect(p.locator('.selection-pill')).to_contain_text('Nhóm 2')
   await p.screenshot(path=str(OUT/'group-fullscreen.png'),full_page=True)
   passed('Model thật phân biệt hai người và tự gộp nhóm, không đếm mặt/cơ thể hai lần')
   candidate=p.locator('.candidate-box[data-kind=person]').first;box=await candidate.bounding_box();assert box
   await p.locator('.viewfinder').click(position={'x':box['x']+box['width']/2,'y':box['y']+box['height']/2})
   await expect(p.locator('.camera-app')).to_have_attribute('data-selected-kind','person')
   await p.get_by_role('button',name='Cả nhóm (2)',exact=True).click();await expect(p.locator('.camera-app')).to_have_attribute('data-selected-kind','group')
   passed('Chạm chọn một người rồi chọn cả nhóm bằng vị trí nhận từ model thật')
   await p.evaluate('window.__blank=true;window.__groupScene=false')
   await expect(p.locator('.camera-app')).to_have_attribute('data-selected-kind','lost',timeout=6000)
   await expect(p.locator('.selected-subject')).to_have_count(0)
   passed('Nhóm mất khỏi ảnh thì giữ trạng thái mất dấu, không chuyển bừa chủ thể')
   await p.get_by_role('button',name='Bỏ chọn chủ thể',exact=True).click()
   await p.evaluate("async()=>{const image=new Image();image.src='/images/test-object.jpg';await image.decode();window.__extraImage=image;}")
   await wait(p,"document.querySelector('.camera-app')?.dataset.selectedKind==='object'",20)
   await expect(p.locator('.selection-pill')).to_contain_text(__import__('re').compile('Mèo|Chó'))
   await p.screenshot(path=str(OUT/'object-fullscreen.png'),full_page=True)
   passed('Model COCO thật nhận đồ vật/động vật trong ảnh thử, không ép thành người')
   selected=p.locator('.selected-subject');b=await selected.bounding_box();assert b
   await p.locator('.viewfinder').click(position={'x':b['x']+b['width']/2,'y':b['y']+b['height']/2})
   await expect(p.locator('.selection-pill')).to_contain_text('Đã chọn')
   passed('Chạm khóa vật được chọn bằng bbox thật')
   await p.get_by_role('button',name='Bỏ chọn chủ thể',exact=True).click()
   await p.get_by_role('button',name='Điều chỉnh zoom camera',exact=True).click()
   await p.get_by_role('slider',name='Mức zoom camera',exact=True).fill('1.2')
   await wait(p,'window.__testZoom===1.2 && !document.querySelector(".shutter-button").disabled')
   await p.get_by_role('button',name='Điều chỉnh zoom camera',exact=True).click()
   await p.wait_for_timeout(400)
   expected=await p.evaluate("()=>{const v=document.querySelector('video'),c=document.createElement('canvas');c.width=390;c.height=844;c.getContext('2d').drawImage(v,0,0,390,844);return c.toDataURL('image/jpeg',.94).split(',')[1]}")
   await p.get_by_role('button',name='Chụp ảnh',exact=True).click()
   async with p.expect_download() as info:await p.get_by_role('button',name='Tải ảnh về máy',exact=True).click()
   target=OUT/'native-zoom-photo.jpg';await(await info.value).save_as(str(target))
   with Image.open(target) as image,Image.open(io.BytesIO(base64.b64decode(expected))) as preview:
    assert image.size==preview.size==(390,844)
    mae=sum(ImageStat.Stat(ImageChops.difference(image.convert('RGB'),preview.convert('RGB'))).mean)/3
    assert mae<8,mae
   REPORT['previewExportMeanRgbDifference']=mae
   passed('Ảnh tải về khớp pixel camera sau zoom, không chứa overlay và không zoom CSS giả')
   await p.get_by_role('button',name='Chụp tiếp',exact=True).click()
   await wait(p,"document.querySelector('.camera-app')?.dataset.visionState==='ready'")
   passed('Chụp tiếp tái dùng worker đã tải')
   await p.evaluate("Object.defineProperty(document,'hidden',{configurable:true,get:()=>true});document.dispatchEvent(new Event('visibilitychange'))")
   await expect(p.get_by_role('button',name='Mở lại camera',exact=True)).to_be_visible();await expect(p.locator('.selected-subject')).to_have_count(0)
   passed('Rời trang dừng camera và xóa hộp nhận chủ thể')
   await p.evaluate("Object.defineProperty(document,'hidden',{configurable:true,get:()=>false})")
   await p.get_by_role('button',name='Mở lại camera',exact=True).click()
   await wait(p,"document.querySelector('.camera-app')?.dataset.visionState==='ready'")
   await p.evaluate('navigator.serviceWorker.ready');await wait(p,'navigator.serviceWorker.controller!==null')
   cached=await p.evaluate("async()=>{const a=[];for(const n of await caches.keys())for(const r of await(await caches.open(n)).keys())a.push(r.url);return a}")
   assert sum('/vision/' in x for x in cached)==4,cached
   assert not any('/api/' in x or x.startswith('blob:') or 'test-object' in x for x in cached)
   await c.set_offline(True);await p.reload(wait_until='domcontentloaded')
   await wait(p,"document.querySelector('.selected-subject')?.dataset.kind==='person'",45)
   assert not posts
   passed('Camera mở lại offline vẫn nhận người; cache không chứa ảnh riêng hoặc API')
   await c.close();assert not errors,errors
   passed('Không có lỗi JavaScript trong các luồng nhận hình thật')
   await browser.close()
  (OUT/'vision-report.json').write_text(json.dumps(REPORT,ensure_ascii=False,indent=2)+'\n');print('DONE',len(REPORT['checks']),'groups',flush=True)
 finally:
  temp_image.unlink(missing_ok=True);server.terminate()
  try:server.wait(timeout=5)
  except subprocess.TimeoutExpired:server.kill()
if __name__=='__main__':asyncio.run(main())
