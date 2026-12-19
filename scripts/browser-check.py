"""Fullscreen UI, camera capability contract and Gemini integration checks.
Camera hardware, detector results and Gemini are simulated here; real model checks are separate.
"""
import asyncio,base64,io,json,os,subprocess,time,urllib.request
from pathlib import Path
from PIL import Image,ImageChops,ImageStat
from playwright.async_api import async_playwright,expect
ROOT=Path(__file__).resolve().parents[1]
OUT=ROOT/'artifacts'/'fullscreen'
URL='http://127.0.0.1:3012'
REPORT={'realGeminiTested':False,'physicalAndroidTested':False,'nativeZoomHardwareTested':False,'checks':[]}
def passed(name):
 REPORT['checks'].append({'name':name,'status':'passed'});print('PASS',name,flush=True)
async def wait(page,expression,timeout=15):
 end=time.monotonic()+timeout
 while time.monotonic()<end:
  if await page.evaluate('()=>('+expression+')'):return
  await page.wait_for_timeout(100)
 raise AssertionError(expression)
async def ready(page):
 await page.goto(URL,wait_until='networkidle')
 await wait(page,"document.querySelector('video')?.videoWidth>0 && !document.querySelector('.shutter-button').disabled")
 await wait(page,"document.querySelector('.camera-app')?.dataset.visionState==='ready'")
async def health(route):await route.fulfill(json={'status':'ok','aiConfigured':True,'autoIntervalMs':12000})
def ai_response(data,kind='thirds',tip='Chủ thể đã chọn rõ. Thử cân khoảng trống bên cạnh.'):
 return {'frameId':data['frameId'],'contextTag':data.get('context',{}).get('tag'),'analyzedAt':'2026-12-19T03:00:00.000Z','analysis':{'status':'ok','sceneMatch':True,'summary':'Khung hình rõ.','assessment':'improve','primaryTip':{'actor':'photographer','action':'none','instruction':tip,'reason':'Điểm nhấn nổi bật.'},'extraTips':[],'overlay':None,'composition':{'kind':kind,'reason':'Có đường nét phù hợp.','alternatives':['diagonal']},'framing':{'action':'zoom_in','amount':'slight','instruction':'Thử zoom gần hơn một chút quanh chủ thể đã chọn.','reason':'Giảm chi tiết thừa.'},'subjectAssessment':{'kind':data.get('context',{}).get('subject',{}).get('kind','object') if data.get('context',{}).get('subject') else 'unclear','count':data.get('context',{}).get('subject',{}).get('count',0) if data.get('context',{}).get('subject') else 0},'principles':['subject','distance']}}
async def main():
 OUT.mkdir(parents=True,exist_ok=True)
 server=subprocess.Popen(['node','dist-server/index.js'],cwd=ROOT,env={**os.environ,'PORT':'3012','GEMINI_API_KEY':'','NODE_ENV':'production'},stdout=subprocess.PIPE,stderr=subprocess.STDOUT)
 try:
  for _ in range(100):
   try:urllib.request.urlopen(URL+'/api/health',timeout=1);break
   except Exception:await asyncio.sleep(.1)
  async with async_playwright() as pw:
   args={'headless':True,'args':['--no-sandbox','--disable-dev-shm-usage','--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader']}
   if os.getenv('CHROMIUM_EXECUTABLE'):args['executable_path']=os.environ['CHROMIUM_EXECUTABLE']
   browser=await pw.chromium.launch(**args);REPORT['browser']=browser.version;errors=[]
   fixture=(ROOT/'scripts/browser-fixtures.js').read_text()
   async def context(width=390,height=844,extra=''):
    c=await browser.new_context(viewport={'width':width,'height':height})
    await c.add_init_script('window.__useFakeVision=true;'+fixture+extra)
    p=await c.new_page();p.on('pageerror',lambda e:errors.append(str(e)))
    return c,p
   for w,h in [(320,740),(360,800),(390,844),(412,915),(844,390),(1440,1000)]:
    c,p=await context(w,h);await ready(p)
    assert await p.evaluate('document.documentElement.scrollWidth<=innerWidth+1 && document.documentElement.scrollHeight<=innerHeight+1')
    frame=await p.locator('.viewfinder').bounding_box();assert abs(frame['width']-w)<1 and abs(frame['height']-h)<1
    box=await p.locator('.shutter-button').bounding_box();assert box['y']+box['height']<=h
    await expect(p.get_by_role('button',name='Người',exact=True)).to_have_count(0)
    await expect(p.get_by_role('button',name='Phong cảnh',exact=True)).to_have_count(0)
    if w in [390,1440]:await p.screenshot(path=str(OUT/('camera-mobile.png' if w==390 else 'camera-desktop.png')),full_page=True)
    passed(f'Camera mở ngay, phủ {w}×{h}, không tràn và không có chọn Người/Vật');await c.close()
   c,p=await context();await ready(p)
   await p.locator('.viewfinder').click(position={'x':int(390*.72),'y':int(844*.38)})
   await expect(p.locator('.camera-app')).to_have_attribute('data-selected-kind','object')
   await expect(p.locator('.selection-pill')).to_contain_text('Chai')
   passed('Chạm đồ vật được ưu tiên dù có người trong cùng ảnh')
   await p.get_by_role('button',name='Bỏ chọn chủ thể',exact=True).click()
   await p.evaluate("window.__testDetections=[{kind:'face',label:'face',score:.95,box:{x:.16,y:.24,width:.2,height:.22}},{kind:'face',label:'face',score:.95,box:{x:.64,y:.24,width:.2,height:.22}}]")
   await expect(p.locator('.camera-app')).to_have_attribute('data-selected-kind','group')
   await expect(p.locator('.selection-pill')).to_contain_text('Nhóm 2')
   await p.locator('.viewfinder').click(position={'x':int(390*.25),'y':int(844*.34)})
   await expect(p.locator('.camera-app')).to_have_attribute('data-selected-kind','person')
   await p.get_by_role('button',name='Cả nhóm (2)',exact=True).click()
   await expect(p.locator('.camera-app')).to_have_attribute('data-selected-kind','group')
   passed('Tự nhận nhóm, chọn một người và gộp cả nhóm không cần chọn loại')
   await p.get_by_role('button',name='Bỏ chọn chủ thể',exact=True).click()
   await p.mouse.move(80,180);await p.mouse.down();await p.mouse.move(200,300,steps=5);await p.mouse.up()
   await expect(p.locator('.camera-app')).to_have_attribute('data-selected-kind','region')
   await expect(p.locator('.selection-pill')).to_contain_text('Vùng')
   passed('Kéo khoanh vùng chưa nhận diện, không giả thành người hay đồ vật')
   await p.get_by_role('button',name='Bỏ chọn chủ thể',exact=True).click()
   await p.get_by_role('button',name='Bố cục',exact=True).click()
   await expect(p.locator('.composition-gallery>button')).to_have_count(12)
   await p.get_by_role('button',name='Đường chữ S',exact=True).click()
   await expect(p.locator('.viewfinder>.composition-overlay')).to_have_attribute('data-composition','s_curve')
   await expect(p.locator('.subject-target')).to_have_count(0)
   passed('12 bố cục giữ mẫu được và ẩn mục tiêu tự động khi giữ mẫu khác')
   await p.get_by_role('button',name='Đang giữ mẫu',exact=True).click();await p.get_by_role('button',name='Để AI tự gợi ý',exact=True).click()
   await p.get_by_role('button',name='Điều chỉnh zoom camera',exact=True).click()
   await p.get_by_role('slider',name='Mức zoom camera',exact=True).fill('2')
   await wait(p,'window.__testZoom===2 && !document.querySelector(".shutter-button").disabled')
   await expect(p.locator('.zoom-chip')).to_contain_text('2×')
   assert await p.evaluate('window.__testZoomCalls.some(x=>x.value===2)')
   await p.get_by_role('button',name='Điều chỉnh zoom camera',exact=True).click()
   passed('Zoom gọi applyConstraints thật của track, đọc lại settings, không chỉ phóng CSS')
   await p.route('**/api/health',health);await p.reload(wait_until='networkidle');await wait(p,"document.querySelector('video')?.videoWidth>0")
   # Upload remains manual and preserves consent per image.
   calls=[]
   async def provider(route):
    d=route.request.post_data_json;calls.append(d);await route.fulfill(json=ai_response(d))
   await p.route('**/api/analyze',provider)
   await p.get_by_label('Chọn ảnh JPG, PNG hoặc WebP',exact=True).set_input_files(str(ROOT/'public/images/mountain.jpg'))
   await expect(p.locator('.source-image')).to_be_visible();assert not calls
   assert await p.locator('video').evaluate('(v)=>v.srcObject===null')
   await p.get_by_role('button',name='AI gợi ý',exact=True).click()
   await p.get_by_role('button',name='Đồng ý, phân tích ảnh',exact=True).click()
   await expect(p.locator('.modal[open]').get_by_text('Chủ thể đã chọn rõ. Thử cân khoảng trống bên cạnh.',exact=True)).to_be_visible()
   assert calls[-1]['mode']==calls[-1]['preset']=='auto' and calls[-1]['context']['source']=='image'
   passed('Ảnh từ máy không tự gửi; Gemini nhận đúng context và schema có gợi ý zoom')
   await p.get_by_role('button',name='Đóng cửa sổ',exact=True).click()
   for ratio in ['full','3:4','4:3','9:16','1:1']:
    await p.get_by_role('button',name='Tùy chọn chụp',exact=True).click()
    await p.locator('.ratio-options').get_by_role('button',name='Toàn màn hình' if ratio=='full' else ratio,exact=True).click()
    await p.get_by_role('button',name='Tiếp tục chụp',exact=True).click()
    await p.get_by_role('button',name='Chụp ảnh',exact=True).click()
    async with p.expect_download() as info:await p.get_by_role('button',name='Tải ảnh về máy',exact=True).click()
    path=OUT/('crop-'+ratio.replace(':','x')+'.jpg');await(await info.value).save_as(str(path))
    with Image.open(path) as im:
     expected=390/844 if ratio=='full' else int(ratio.split(':')[0])/int(ratio.split(':')[1])
     assert abs(im.width/im.height-expected)<.005 and im.format=='JPEG'
    await p.get_by_role('button',name='Chụp tiếp',exact=True).click()
   passed('Ảnh xuất cả 5 tỷ lệ khớp khung nhìn, gồm Toàn màn hình')
   await p.get_by_role('button',name='Tùy chọn chụp',exact=True).click();await p.get_by_role('button',name='Cảm hứng nhiếp ảnh',exact=True).click()
   await expect(p.locator('.principle-list article')).to_have_count(15)
   assert await p.locator('.principle-list a').evaluate_all('(a)=>a.every(x=>x.href.startsWith("https://"))')
   passed('15 nguyên tắc nhiếp ảnh có nguồn, không nhận vơ là công thức đầy đủ');await c.close()
   c,p=await context();await p.route('**/api/health',health);manual_calls=[]
   async def manual_camera(route):
    d=route.request.post_data_json;manual_calls.append(d);await route.fulfill(json=ai_response(d,tip='Gemini đang tư vấn đúng vật đã chạm.'))
   await p.route('**/api/analyze',manual_camera);await ready(p)
   await p.locator('.viewfinder').click(position={'x':280,'y':315})
   await p.get_by_role('button',name='Mở bảng gợi ý AI',exact=True).click()
   await p.get_by_role('button',name='Phân tích khung hiện tại',exact=True).click()
   await p.get_by_role('button',name='Đồng ý, phân tích ảnh',exact=True).click()
   await expect(p.get_by_text('Gemini đang tư vấn đúng vật đã chạm.',exact=True)).to_be_visible()
   assert len(manual_calls)==1 and manual_calls[0]['context']['source']=='camera'
   assert manual_calls[0]['context']['subject']['kind']=='object' and manual_calls[0]['context']['subject']['selected']
   await p.get_by_role('button',name='Áp dụng 1.1×',exact=True).click()
   await wait(p,'window.__testZoom===1.1')
   await p.get_by_role('button',name='Đóng cửa sổ',exact=True).click()
   await expect(p.get_by_text('Gemini đang tư vấn đúng vật đã chạm.',exact=True)).to_have_count(0)
   passed('Phân tích camera thủ công hiển thị Gemini theo vật đã chọn và áp dụng zoom được');await c.close()
   c,p=await context(extra='window.__noNativeZoom=true;');await ready(p)
   await p.get_by_role('button',name='Điều chỉnh zoom camera',exact=True).click()
   await expect(p.locator('.zoom-drawer')).to_contain_text('chưa cho điều khiển zoom')
   await expect(p.get_by_role('slider',name='Mức zoom camera',exact=True)).to_have_count(0)
   passed('Camera không hỗ trợ zoom hiện hướng dẫn tiến/lùi, không bịa ống kính');await c.close()
   c,p=await context(extra='window.__rejectZoom=true;');await ready(p)
   await p.get_by_role('button',name='Điều chỉnh zoom camera',exact=True).click();await p.get_by_role('slider',name='Mức zoom camera',exact=True).fill('2')
   await expect(p.locator('.toast')).to_contain_text('chưa áp dụng được')
   assert await p.evaluate('window.__testZoom===1')
   passed('Lỗi zoom giữ giá trị thật và camera vẫn hoạt động');await c.close()
   c,p=await context();await p.route('**/api/health',health)
   pending=asyncio.Event();release=asyncio.Event();calls=[]
   async def delayed(route):
    d=route.request.post_data_json;calls.append(d);pending.set();await release.wait()
    try:await route.fulfill(json=ai_response(d,tip='Gợi ý của chủ thể cũ phải bị bỏ.'))
    except Exception:pass
   await p.route('**/api/analyze',delayed);await ready(p)
   assert not calls
   await p.get_by_role('button',name='Bật Gemini bổ sung',exact=True).click();await p.get_by_role('button',name='Đồng ý, bật Gemini bổ sung',exact=True).click()
   await asyncio.wait_for(pending.wait(),15)
   assert calls[0]['context']['subject']['kind']=='person'
   await p.locator('.viewfinder').click(position={'x':280,'y':315});release.set();await p.wait_for_timeout(700)
   await p.get_by_role('button',name='Mở bảng gợi ý AI',exact=True).click()
   await expect(p.get_by_text('Gợi ý của chủ thể cũ phải bị bỏ.',exact=True)).to_have_count(0)
   passed('Đổi chủ thể trong lúc Gemini chờ: hủy và bỏ phản hồi cũ');await c.close()
   c,p=await context(extra="navigator.mediaDevices.getUserMedia=()=>Promise.reject(new DOMException('Denied','NotAllowedError'));")
   await p.goto(URL,wait_until='networkidle');await expect(p.get_by_text('Chưa được cấp quyền camera.',exact=False)).to_be_visible()
   await expect(p.locator('.camera-placeholder').get_by_role('button',name='Chọn ảnh có sẵn',exact=True)).to_be_visible()
   passed('Từ chối quyền camera vẫn chọn ảnh và nhận hướng dẫn được');await c.close()
   c,p=await context();await ready(p)
   await p.evaluate("Object.defineProperty(document,'hidden',{configurable:true,get:()=>true});document.dispatchEvent(new Event('visibilitychange'))")
   await expect(p.get_by_role('button',name='Mở lại camera',exact=True)).to_be_visible();assert await p.locator('video').evaluate('(v)=>v.srcObject===null')
   passed('Rời trang dừng track camera và chỉ mở lại khi chủ động');await c.close()
   assert not errors,errors;passed('Không có lỗi JavaScript trong các luồng đã theo dõi')
   await browser.close()
  (OUT/'browser-report.json').write_text(json.dumps(REPORT,ensure_ascii=False,indent=2)+'\n')
  print('DONE',len(REPORT['checks']),'groups',flush=True)
 finally:
  server.terminate()
  try:server.wait(timeout=5)
  except subprocess.TimeoutExpired:server.kill()
if __name__=='__main__':asyncio.run(main())
