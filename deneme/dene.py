import subprocess as sp, re, time, os, threading
os.makedirs('sonuc',exist_ok=True)
P='com.alperen.konumalarmi'
def sh(c,t=60):
    try:return sp.run(c,shell=True,capture_output=True,text=True,timeout=t).stdout
    except Exception as e:return f'HATA {e}'
A=lambda c,t=60:sh('adb shell '+c,t)
n=[0]
def shot(l):
    sh(f'adb exec-out screencap -p > sonuc/{n[0]:02d}-{l}.png');n[0]+=1
D=None
def nodes():
    global D
    x=''
    for _ in range(3):
        try:
            if D is None:
                import uiautomator2 as u2
                D=u2.connect()
                D.jsonrpc.setConfigurator({'waitForIdleTimeout':0,'waitForSelectorTimeout':0})
            x=D.dump_hierarchy();break
        except Exception as e:print('DUMP',repr(e)[:200],flush=True);D=None;time.sleep(2)
    r=[]
    for m in re.finditer(r'<node [^>]*>',x):
        g=lambda k:(re.search(k+r'="([^"]*)"',m[0]) or [0,''])[1]
        b=list(map(int,re.findall(r'\d+',g('bounds'))))
        r.append((g('text'),g('content-desc'),g('resource-id'),b))
    return r
_nodes=nodes
def nodes():
    for _ in range(8):
        N=_nodes();w=[b for t,d,i,b in N if t=='Wait']
        if not w:return N
        b=w[0];A(f'input tap {(b[0]+b[2])//2} {(b[1]+b[3])//2}');print('BEKLE',flush=True);time.sleep(3)
    return N
def tap(*ws,wait=1.5,tries=4):
    for _ in range(tries):
        N=nodes()
        for w in ws:
            for t,d,i,b in reversed(N):
                if w.lower() in (t+'|'+d+'|'+i).lower() and b[2]>b[0]:
                    A(f'input tap {(b[0]+b[2])//2} {(b[1]+b[3])//2}');print('DOKUN',w,b,flush=True);time.sleep(wait);return b
        time.sleep(1)
    print('YOK',ws,[(t or d) for t,d,i,b in N if t or d][:40],flush=True)
def geo(la,lo):
    sh(f'adb emu geo fix {lo} {la}')
HOME=(40.9925,29.0232)
print(sh('adb install -g app.apk' if 0 else 'adb install app.apk',200))
A('settings put global hide_error_dialogs 1');time.sleep(25);A('settings put secure location_mode 3');geo(*HOME)
t0=time.time();print('u2',len(nodes()),round(time.time()-t0,1),flush=True)
stop=[0]
pos=[*HOME]
def feed():
    while not stop[0]:geo(*pos);time.sleep(2)
threading.Thread(target=feed,daemon=True).start()
sh('adb logcat -c')
nodes();time.sleep(8);nodes()
A(f'monkey -p {P} -c android.intent.category.LAUNCHER 1')
time.sleep(3);shot('acilis');time.sleep(9);shot('liste')
tap('Yeni bilet kes');shot('izin-konum')
tap('permission_allow_foreground_only_button','While using the app',wait=.5)
shot('harita-hemen');time.sleep(10);shot('harita')
A('input tap 540 900');time.sleep(.25);shot('pin-buyurken');time.sleep(2.5);shot('pin')
def pinyeri():
    import io
    from PIL import Image
    im=Image.open(io.BytesIO(sp.run('adb exec-out screencap -p',shell=True,capture_output=True).stdout)).convert('RGB')
    q=[(x,y) for y in range(300,1450,4) for x in range(60,1020,4) if sum(abs(a-b) for a,b in zip(im.getpixel((x,y)),(232,67,110)))<24]
    if not q:return None
    X=sorted(a for a,b in q);Y=sorted(b for a,b in q);return [X[len(X)//2],Y[len(Y)//2]]
pin=pinyeri();print('PIN',pin,flush=True);pin=pin or [540,600]
th=threading.Thread(target=lambda:A(f'input swipe {pin[0]} {pin[1]} {pin[0]-200} {pin[1]+300} 4000'));th.start()
time.sleep(2.2);shot('surukleme');th.join();time.sleep(1.5);shot('birakti');print('PIN',pinyeri(),flush=True)
A('input swipe 800 500 500 700 600');time.sleep(2);shot('harita-kaydi')
tap('1 km',wait=.3);shot('daire-buyurken');time.sleep(2);shot('1km')
tap('500 m');
pos[:]=[41.06,29.0232];time.sleep(6)
tap('Bileti kes',wait=2.5);shot('izin-arka')
tap('Allow all the time',wait=1.5);shot('izin-arka2');A('input keyevent 4');time.sleep(2);shot('donus')
tap('permission_allow_button','Allow',wait=.6);shot('makas');time.sleep(1);shot('makas2');time.sleep(3);shot('liste2')
print([(t or d) for t,d,i,b in nodes() if t or d])
time.sleep(5);shot('uzaklik')
tap('Yeni bilet kes');time.sleep(6);A('input tap 540 900');time.sleep(3);shot('ikinci');tap('Bileti kes',wait=.1);shot('ikinci-makas');time.sleep(.3);shot('ikinci-makas2');time.sleep(4)
tap('1 km',tries=1) if 0 else None
print(sh('adb root'));time.sleep(3)
x=sh(f"adb shell 'cat /data/data/{P}/databases/*Storage* /data/data/{P}/databases/*Storage*-wal' | strings | grep -a latitude | tail -1")
print('KAYIT',x[:400]);m=re.findall(r'"(latitude|longitude)":([\d.]+)',x)
T=(float(m[0][1]),float(m[1][1])) if len(m)>1 else HOME
print('HEDEF',T,flush=True)
A('input keyevent 3');time.sleep(2);A('cmd statusbar expand-notifications');time.sleep(2);shot('takip-bildirimi');A('cmd statusbar collapse')
A('input keyevent 26');time.sleep(5)
print('KILITLI',A('dumpsys power | grep mWakefulness='))
S0=tuple(pos)
for k in range(12):
    pos[:]=[S0[i]+(T[i]-S0[i])*(k+1)/12 for i in (0,1)];time.sleep(6)
    on='channel=konum-alarmi-v1' in A('dumpsys notification --noredact')
    print('ADIM',k,pos,'alarm' if on else '-',flush=True)
    if on:break
time.sleep(8)
print('SES',A('dumpsys audio | grep -iE "player piid|state:started" | tail -12'))
print('OYNATICI',A("dumpsys audio | grep -E 'AudioPlaybackConfiguration' | tail -5"));print('TITRESIM',A('dumpsys vibrator_manager | grep -iE "isVibrating|mCurrentVibration" | head'))
shot('kilit');A('input keyevent 224');time.sleep(2);shot('kilit-acik');A('wm dismiss-keyguard');time.sleep(1)
A(f'monkey -p {P} -c android.intent.category.LAUNCHER 1');time.sleep(3);shot('calan');time.sleep(3);shot('calan2')
stop[0]=1
open('sonuc/log.txt','w').write(sh('adb logcat -d',120))
print(sh('adb logcat -d -s ReactNativeJS:* AndroidRuntime:E')[-6000:])
