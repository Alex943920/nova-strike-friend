#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""NOVA STRIKE — NEW6 全面排查与性能专项治理 INTERNAL ONLY 构建脚本

基线（只读，绝不覆盖）：../38_B67_NEW6主菜单易用性重制/nova_strike_menu_NEW6.html
sha256 = 33abeafcd2498e883b00a0e82dae15d8dc2f6efe0a9f8c789b666a40d7418483

所有修改均通过本脚本显式列出：运行时模块注入 + 精确锚点源码替换（每个锚点强制出现次数校验），
构建完成后对所有内联 <script> 块执行 node --check 语法检查，连续构建两次字节级一致性断言。
产物标记：标题 / meta / window.__NS_INTERNAL__ / body[data-build] / 屏幕顶部 INTERNAL ONLY 角标。
"""
import hashlib
import io
import os
import subprocess
import tempfile

HERE = os.path.dirname(os.path.abspath(__file__))
BASE = os.path.abspath(os.path.join(HERE, '..', '38_B67_NEW6主菜单易用性重制', 'nova_strike_menu_NEW6.html'))
BASE_SHA = '33abeafcd2498e883b00a0e82dae15d8dc2f6efe0a9f8c789b666a40d7418483'
OUT = os.path.join(HERE, 'nova_strike_NEW6_INTERNAL.html')


def sha256(b):
    return hashlib.sha256(b).hexdigest()


PATCH_LOG = []
RECORD = True
BUILD_VERSION = 'NS-INTERNAL-2026.12.24-r5'


def _line_of(text, idx):
    return text.count('\n', 0, idx) + 1


def rep_once(text, old, new, label=''):
    cnt = text.count(old)
    if cnt != 1:
        raise SystemExit('anchor count %d (expected 1) for %s: %r' % (cnt, label or old[:80], old[:140]))
    if RECORD:
        PATCH_LOG.append({'label': label or old[:60], 'kind': 'replace',
                          'anchor': old[:120], 'line': _line_of(text, text.index(old)),
                          'before': old, 'after': new})
    return text.replace(old, new, 1)


def rep_span(text, start_anchor, end_anchor, new_inner, label='', include_end=False):
    sc = text.count(start_anchor)
    if sc != 1:
        raise SystemExit('start anchor count %d for %s: %r' % (sc, label, start_anchor[:100]))
    s = text.index(start_anchor)
    e = text.find(end_anchor, s + len(start_anchor))
    if e < 0:
        raise SystemExit('end anchor not found after start for %s: %r' % (label, end_anchor[:100]))
    stop = e + (len(end_anchor) if include_end else 0)
    if RECORD:
        PATCH_LOG.append({'label': label, 'kind': 'span',
                          'anchor': start_anchor + ' ... ' + end_anchor,
                          'line': _line_of(text, s),
                          'before': text[s:stop], 'after': new_inner})
    return text[:s] + new_inner + text[stop:]


def build_once(base, mods):
    t = base
    # ---------- 0. 保留完整性检查 ----------
    for tok in ['__NS_NEW5_CORE__', 'NS_EB_HALO', 'function update(dt){', 'function spawnEnemy(', 'window.NSM_HOST_SURVIVAL = true;']:
        if tok not in t:
            raise SystemExit('baseline missing token: ' + tok)

    # ---------- 1. 标题与 INTERNAL ONLY 标记 ----------
    import re as _re
    m_title = _re.search(r'<title>[^<]*</title>', t)
    title_before = m_title.group(0)
    title_after = '<title>NOVA STRIKE · NEW6 专项治理 r5 · INTERNAL ONLY</title>\n<meta name="ns-internal-version" content="%s">' % BUILD_VERSION
    t, n_title = _re.subn(r'<title>[^<]*</title>', title_after.replace('\\', '\\\\'), t, count=1)
    if n_title != 1:
        raise SystemExit('title tag replace failed')
    if RECORD:
        PATCH_LOG.append({'label': 'title + internal version meta', 'kind': 'regex',
                          'anchor': title_before, 'line': _line_of(t, t.index('ns-internal-version')),
                          'before': title_before, 'after': title_after})

    # ---------- 2. 几何/碰撞/AI 热路径 CPU 优化 ----------
    # segHitsObstacle 零数组分配（原版每次墙检测分配 slabs 外数组+4子数组）
    t = rep_span(t, 'function segHitsObstacle(o,ax,az,bx,bz,pad){', 'function hasClearSight(',
                 '''function segHitsObstacle(o,ax,az,bx,bz,pad){
  pad=pad||0;
  const dx=bx-ax,dz=bz-az,u=o.userData;
  if(u&&u.kind==='wall'){
    if(u._ca===undefined){u._ca=Math.cos(u.ang||0);u._sa=Math.sin(u.ang||0);}
    const ca=u._ca,sa=u._sa,ox=o.position.x,oz=o.position.z;
    const x1=(ax-ox)*ca-(az-oz)*sa,z1=(ax-ox)*sa+(az-oz)*ca;
    const x2=(bx-ox)*ca-(bz-oz)*sa,z2=(bx-ox)*sa+(az-oz)*ca;
    const ex=u.halfL+pad,ez=u.halfW+pad,ux=x2-x1,uz=z2-z1;
    let t0=0,t1=1,p,q,r;
    p=-ux;q=x1+ex;if(Math.abs(p)<1e-9){if(q<0)return false}else{r=q/p;if(p<0){if(r>t1)return false;if(r>t0)t0=r}else{if(r<t0)return false;if(r<t1)t1=r}}
    p=ux;q=ex-x1;if(Math.abs(p)<1e-9){if(q<0)return false}else{r=q/p;if(p<0){if(r>t1)return false;if(r>t0)t0=r}else{if(r<t0)return false;if(r<t1)t1=r}}
    p=-uz;q=z1+ez;if(Math.abs(p)<1e-9){if(q<0)return false}else{r=q/p;if(p<0){if(r>t1)return false;if(r>t0)t0=r}else{if(r<t0)return false;if(r<t1)t1=r}}
    p=uz;q=ez-z1;if(Math.abs(p)<1e-9){if(q<0)return false}else{r=q/p;if(p<0){if(r>t1)return false;if(r>t0)t0=r}else{if(r<t0)return false;if(r<t1)t1=r}}
    return t0<=t1;
  }
  const rad=1.08+pad,len2=dx*dx+dz*dz;
  const tt=len2>1e-9?Math.max(0,Math.min(1,((o.position.x-ax)*dx+(o.position.z-az)*dz)/len2)):0;
  const cx=ax+dx*tt-o.position.x,cz=az+dz*tt-o.position.z;
  return cx*cx+cz*cz<rad*rad;
}
''', 'segHitsObstacle')

    # hitObstacle / pushOutObstacle 三角缓存（墙不旋转，免每次 cos/sin）
    t = rep_span(t, 'function hitObstacle(', 'function segHitsObstacle(',
                 '''function hitObstacle(o,x,z,pad){
  const dx=x-o.position.x,dz=z-o.position.z,u=o.userData;
  if(u&&u.kind==='wall'){
    if(u._ca===undefined){u._ca=Math.cos(u.ang||0);u._sa=Math.sin(u.ang||0);}
    const ca=u._ca,sa=u._sa;
    const lx=dx*ca-dz*sa,lz=dx*sa+dz*ca;
    return Math.abs(lx)<u.halfL+pad&&Math.abs(lz)<u.halfW+pad;
  }
  return Math.hypot(dx,dz)<1.08+pad;
}
''', 'hitObstacle')
    t = rep_span(t, 'function pushOutObstacle(', 'function spawnPillarAt(',
                 '''function pushOutObstacle(o,p,base,rad){
  const dx=p.x-o.position.x,dz=p.z-o.position.z,u=o.userData;
  if(u&&u.kind==='wall'){
    if(u._ca===undefined){u._ca=Math.cos(u.ang||0);u._sa=Math.sin(u.ang||0);}
    const ca=u._ca,sa=u._sa;
    let lx=dx*ca-dz*sa,lz=dx*sa+dz*ca;
    const ex=u.halfL+rad,ez=u.halfW+rad;
    if(Math.abs(lx)>=ex||Math.abs(lz)>=ez)return;
    const px=ex-Math.abs(lx),pz=ez-Math.abs(lz);
    if(px<pz)lx+=(lx>=0?px:-px);else lz+=(lz>=0?pz:-pz);
    p.x=o.position.x+lx*ca+lz*sa;p.z=o.position.z-lx*sa+lz*ca;
  }else{
    const dd=Math.hypot(dx,dz),min=base+rad;
    if(dd<min&&dd>.001){p.x=o.position.x+dx/dd*min;p.z=o.position.z+dz/dd*min}
  }
}
''', 'pushOutObstacle')

    # ---------- 3. 难度 HP 曲线与敌人速度接入独立画像 ----------
    t = rep_once(t, '''const diffMul=()=>{
  const r=(game&&game.room)||0;
  // 极限：明显更高的血量倍率，并随关卡继续爬升（旧版 1.45 到后期偏软）
  if(difficulty==='extreme')return 1.72+Math.min(.45,Math.max(0,r-5)*.03);
  // 中级后期缓慢加压，避免 10 房后 Build 成型就滚雪球
  if(difficulty==='medium')return 1.34+Math.min(.26,Math.max(0,r-4)*.04);
  return 1;
};''', '''const diffMul=()=>{const r=(game&&game.room)||0,P=nsDiffProfile();return P.hpBase+Math.min(P.hpCap,Math.max(0,r-P.hpStart)*P.hpStep);};''', 'diffMul')
    t = rep_once(t,
                 'const spdMul=(game.endless&&game.room>FINAL_SECTOR?1+Math.min(.8,Math.sqrt(game.room-FINAL_SECTOR)*.065):1)*(game.extreme?1.18:1);',
                 'const spdMul=(game.endless&&game.room>FINAL_SECTOR?1+Math.min(.8,Math.sqrt(game.room-FINAL_SECTOR)*.065):1)*nsDiffProfile().spdMul;',
                 'spdMul')

    # ---------- 4. newRun 跨局顿帧/步长残留卫生（保留局内正常 hitStop 与 grace 无敌） ----------
    t = rep_once(t, 'camPunch=0;camKickX=0;camKickZ=0;if(typeof b62HurtReset',
                 'try{hitStop=0;}catch(_e){}try{acc=0;}catch(_e){}camPunch=0;camKickX=0;camKickZ=0;if(typeof b62HurtReset',
                 'newRun hitstop/acc reset')

    # ---------- 5. update(dt) 顶部：tick 序号 + 本地画像 + 空间网格重建 ----------
    t = rep_once(t, 'function update(dt){\n  const g=game;if(!g||g.over||state!==\'play\')return;',
                 'function update(dt){\n  const g=game;if(!g||g.over||state!==\'play\')return;g._tickSeq=(g._tickSeq||0)+1;',
                 'update tickSeq')
    t = rep_once(t, "if(typeof b61Tick==='function')b61Tick(dt);",
                 "if(typeof b61Tick==='function')b61Tick(dt);\n  const DP=nsDiffProfile();NSGrid.build(enemies);",
                 'update DP + NSGrid.build')

    # ---------- 6. 增援批次与波间隔使用画像 ----------
    t = rep_once(t, 'const batch=Math.min(g.waveQueue.length,2+(Math.random()<.4?1:0));',
                 'const batch=Math.min(g.waveQueue.length,DP.batchBase+(Math.random()<.4?1:0));', 'wave batch')
    t = rep_once(t, 'g.waveT=(g.waveGap||2.2)+rnd(0,.8)*(g.waveGap?.3:1);',
                 'g.waveT=(g.waveGap||DP.waveGap)+rnd(0,.8)*(g.waveGap?.3:1);', 'wave gap')

    # ---------- 7. 自动瞄准：空间/缓存 LOS，手动瞄准时跳过多余 LOS 扫描 ----------
    t = rep_span(t, '      let seen=null,sd=1e9,near=null,nd=1e9;', '      if(sp===player&&manualAimActive()){',
                 '''      let near=null,nd=1e9;
      for(const e of enemies){if(e.dead)continue;const d2=(e.x-sp.position.x)**2+(e.z-sp.position.z)**2;if(d2<nd){nd=d2;near=e}}
      const isMan=(sp===player&&manualAimActive()),manMp=isMan?manualAimPoint():null;
      let seen=null,sd=1e9;
      if(!isMan||!manMp){
        for(const e of enemies){if(e.dead||e===near&&false)continue;const d2=(e.x-sp.position.x)**2+(e.z-sp.position.z)**2;if(d2<sd&&nsLOS(e,sp.position.x,sp.position.z,g._tickSeq)){sd=d2;seen=e}}
      }
''', 'auto-aim LOS loop')
    # fix tiny placeholder in loop above cleanly
    t = t.replace('if(e.dead||e===near&&false)continue;', 'if(e.dead)continue;')
    # 手动瞄准分支避免重复调用 manualAimPoint
    t = rep_once(t, '        const mp=manualAimPoint();', '        const mp=manMp||manualAimPoint();', 'manual mp reuse')

    # ---------- 8. 光环与穹顶 O(E²) -> NSGrid 邻域查询（结果等价、零临时子数组） ----------
    t = rep_span(t, '  // enemies — support units link and empower nearby hostiles', '  for(let i=enemies.length-1;i>=0;i--){',
                 '''  // enemies — support units link and empower nearby hostiles (NSGrid accelerated, INTERNAL ONLY)
  g.chargeCount=0;
  for(const e of enemies){e.buffed=false;e.buffSrc=null;e.dome=false}
  const _ad=window.__nsAuraD,_ae=window.__nsAuraE;
  for(const sup of enemies){
    if(sup.dead||sup.deployT>0||!(sup.kind==='weaver'||sup.commander))continue;
    const range2=sup.commander?49:81;
    for(let z0=0;z0<4;z0++){_ad[z0]=1e9;_ae[z0]=null}
    const _qn=NSGrid.query(sup.x,sup.z,9);
    for(let q=0;q<_qn;q++){
      const o=NSGrid.queryItems[q];
      if(!o||o.dead||o===sup)continue;
      const dx=o.x-sup.x,dz=o.z-sup.z,d2=dx*dx+dz*dz;
      if(d2>=range2)continue;
      let at=4;if(d2<_ad[3])at=3;if(d2<_ad[2])at=2;if(d2<_ad[1])at=1;if(d2<_ad[0])at=0;
      if(at<4){for(let j=3;j>at;j--){_ad[j]=_ad[j-1];_ae[j]=_ae[j-1]}_ad[at]=d2;_ae[at]=o}
    }
    for(let j=0;j<4;j++){const o=_ae[j];if(o&&!o.buffed){o.buffed=true;o.buffSrc=sup}}
  }
  for(const sup of enemies){
    if(sup.dead||sup.deployT>0||sup.kind!=='aegis')continue;
    const r2=sup.domeR2||30.2;
    const _an=NSGrid.query(sup.x,sup.z,Math.sqrt(r2));
    for(let q=0;q<_an;q++){
      const o=NSGrid.queryItems[q];
      if(o&&!o.dead&&o!==sup&&!o.core&&o.kind!=='boss'){const ddx=o.x-sup.x,ddz=o.z-sup.z;if(ddx*ddx+ddz*ddz<=r2)o.dome=true}
    }
  }
''', 'aura & dome grid loops')

    # 拥挤分离：只查询 3.8u 邻域（最大 minD=3.35u，覆盖全部可碰撞对，结果等价）
    t = rep_span(t, '    for(const o of enemies){\n      if(o===e||o.dead||o.deployT>0||o.core||o.kind===\'boss\'||o.kind===\'core\')continue;',
                 '    const tangX=-dz/dist,tangZ=dx/dist;',
                 '''    const _sepN=NSGrid.query(e.x,e.z,3.8);
    for(let _q=0;_q<_sepN;_q++){
      const o=NSGrid.queryItems[_q];
      if(o===e||o.dead||o.deployT>0||o.core||o.kind==='boss'||o.kind==='core')continue;
      const sx=e.x-o.x,sz=e.z-o.z,sd2=sx*sx+sz*sz,minD=e.r+o.r+.65;
      if(sd2<minD*minD&&sd2>1e-4){const sd=Math.sqrt(sd2),f=(minD-sd)/minD;cohx+=sx/sd*f;cohz+=sz/sd*f}
    }
''', 'separation grid')
    # rep_span above dropped 'const tangX' anchor? include_end=False means text[stop:] starts with end_anchor, so preserved.

    # ---------- 9. 近战反绕圈平滑预判截击（Normal lead=0 不启用；Medium/Extreme 渐进） ----------
    t = rep_once(t, "    if(e.kind==='shooter'){",
                 '''    if(DP.meleeLead>0&&(e.kind==='drone'||e.kind==='swarm'||e.kind==='splitter'||e.kind==='tank')&&dist>4.0&&e.charge<=0&&e.fuse===undefined){
      const _ms=Math.min(1,(dist-4)/6),_ml=nsMeleeLeadSteer(mvx,mvz,_tpx,_tpz,e.x,e.z,(_tvx||0)*60,(_tvz||0)*60,DP.meleeLead,0.55*_ms);
      mvx=_ml.x;mvz=_ml.z;
    }
    if(e.kind==='shooter'){''', 'melee predictive lead')

    # ---------- 10. 射手/狙击 三档节奏、并发槽位与弹速 ----------
    t = rep_once(t, 'fireEnemyShot(e,e.telAng+(e.volley-2)*(g.extreme?.1:.08),g.extreme?11.2:12.4,1,1);',
                 'fireEnemyShot(e,e.telAng+(e.volley-2)*(g.extreme?.1:.08),DP.shooterSpd,1,1);', 'shooter volley shot')
    t = rep_once(t, 'e.volley--;e.volleyT=g.extreme?.16:.115;',
                 'e.volley--;e.volleyT=DP.shooterVolleyGap;', 'shooter volley gap')
    t = rep_once(t, '      const losP=canEngage&&hasClearSight(e.x,e.z,_tpx,_tpz);',
                 '      const losP=canEngage&&nsLOS(e,_tpx,_tpz,g._tickSeq);', 'shooter cached los')
    t = rep_once(t, "if(e.cd<=0&&dist<16&&e.tele<=0&&e.volley<=0&&canEngage&&losP&&((typeof b64MuzzleCount!=='function')||b64MuzzleCount()<6)){",
                 "if(e.cd<=0&&dist<16&&e.tele<=0&&e.volley<=0&&canEngage&&losP&&((typeof b64MuzzleCount!=='function')||b64MuzzleCount()<DP.muzzleCap)){", 'muzzle cap')
    t = rep_once(t, '        const stT=g.extreme?1.0:1.02;\n        const cdT=g.extreme?.82:.8;',
                 '        const stT=DP.shooterTele;\n        const cdT=DP.shooterCd;', 'shooter tele/cd')
    t = rep_once(t, "else if(typeof b60ShotLane==='function')b60ShotLane(e.x,e.z,e.telAng,stT,e.col,{half:1.05,spread:g.extreme?.10:.08,spd:g.extreme?11.2:12.4});",
                 "else if(typeof b60ShotLane==='function')b60ShotLane(e.x,e.z,e.telAng,stT,e.col,{half:1.05,spread:g.extreme?.10:.08,spd:DP.shooterSpd});", 'shooter lane spd match')
    t = rep_once(t, 'if(e.tele>0&&e.tele<dt*1.5&&e.telAng!==undefined&&e.volley<=0&&hasClearSight(e.x,e.z,_tpx,_tpz)){e.volley=3;e.volleyT=0;}',
                 'if(e.tele>0&&e.tele<dt*1.5&&e.telAng!==undefined&&e.volley<=0&&nsLOS(e,_tpx,_tpz,g._tickSeq)){e.volley=3;e.volleyT=0;}', 'shooter fire los cache')
    t = rep_once(t, 'fireEnemyShot(e,e.telAng+(e.shots===1?e.side*.14:0),g.extreme?25:22,e.shots===1?1:2,e.shots===1?1.2:1.6);',
                 'fireEnemyShot(e,e.telAng+(e.shots===1?e.side*.14:0),DP.sniperSpd,e.shots===1?1:2,e.shots===1?1.2:1.6);', 'sniper spd')
    t = rep_once(t, "if(e.cd<=0&&dist<22&&e.tele<=0&&e.shots<=0&&canEngage&&((typeof b64AimCount!=='function')||b64AimCount()<6)&&hasClearSight(e.x,e.z,_tpx,_tpz)){",
                 "if(e.cd<=0&&dist<22&&e.tele<=0&&e.shots<=0&&canEngage&&((typeof b64AimCount!=='function')||b64AimCount()<DP.aimCap)&&nsLOS(e,_tpx,_tpz,g._tickSeq)){", 'sniper cap/los')
    t = rep_once(t, 'const snT=g.extreme?1.15:1.55;', 'const snT=DP.sniperTele;', 'sniper tele')
    t = rep_once(t, '&&(g.chargeCount||0)<2){', '&&(g.chargeCount||0)<DP.chargeCap){', 'charge cap')

    # ---------- 11. 地面危险炸弹刷新间隔与上限按画像（保留完整预警 fuse 时间） ----------
    t = rep_once(t, '    g.hazardSpawnT=g.extreme?rnd(1.55,2.7):rnd(2.6,4.3);\n    if(hazards.length<(g.extreme?5:4))spawnTrailHazard();',
                 '    g.hazardSpawnT=rnd(DP.hazGapMin,DP.hazGapMax);\n    if(hazards.length<DP.hazCap)spawnTrailHazard();', 'hazard spawn profile')

    # ---------- 12. 子弹扫掠碰撞：零分配候选缓冲 + 插入排序（替代每弹 new 数组+push+sort） ----------
    t = rep_span(t, '      const hits=[];', '    if(gone){scene.remove(b.m);',
                 '''      const _HT=window.__nsHT,_HE=window.__nsHE;let hn=0;
      for(const e of enemies){
        if(e.dead||b.hitIds.has(e))continue;
        let t=((e.x-prevX)*sx+(e.z-prevZ)*sz)/sl2;
        if(t<0)t=0;else if(t>1)t=1;
        const cx=prevX+sx*t,cz=prevZ+sz*t,rr=e.r+.3;
        if((e.x-cx)*(e.x-cx)+(e.z-cz)*(e.z-cz)<rr*rr&&hn<128){
          let ins=hn++;while(ins>0&&_HT[ins-1]>t){_HT[ins]=_HT[ins-1];_HE[ins]=_HE[ins-1];ins--}
          _HT[ins]=t;_HE[ins]=e;
        }
      }
      if(hn){
        for(let hi=0;hi<hn;hi++){
          if(gone)break;
          const res=applyBulletHit(b,_HE[hi],g);
          if(res==='gone')gone=true;else if(res==='bounce')break;
        }
      }
    }
''', 'bullet hits scratch')
    # note: rep_span keeps text[stop:] starting with '    if(gone){scene.remove(b.m);' so closing brace above must not duplicate:
    # our new_inner ends with '    }\n' closing the 'if(!gone&&!g.pvp){' block -> correct.

    # ---------- 13. updateHUD 避免每帧 score.toLocaleString ----------
    t = rep_once(t, "  _txt('score',g.score.toLocaleString());",
                 "  if(HUD._sc!==g.score){HUD._sc=g.score;HUD._scStr=g.score.toLocaleString();}_txt('score',HUD._scStr||'');", 'hud score cache')

    # ---------- 14. nextRoom 编队规模/配比/掩体中圈布置 ----------
    t = rep_once(t, '''const count=Math.min((g.coop&&!g.pvp)?19:17,
      (room<3?3:3+Math.round(room*.8))+(g.coop&&!g.pvp?2:0)+
      (g.endless&&room>FINAL_SECTOR?Math.min((g.coop&&!g.pvp)?11:9,Math.floor((room-FINAL_SECTOR)/2)):0)+
      (difficulty==='extreme'?Math.ceil(room*.30):difficulty==='medium'?Math.ceil(room*.20):0));''',
                 '''const _cp=nsDiffProfile();
    const count=Math.min((g.coop&&!g.pvp)?_cp.roomCapCoop:_cp.roomCapSolo,
      (room<3?3:3+Math.round(room*.8))+(g.coop&&!g.pvp?2:0)+
      (g.endless&&room>FINAL_SECTOR?Math.min((g.coop&&!g.pvp)?11:9,Math.floor((room-FINAL_SECTOR)/2)):0)+
      nsRoomExtra(room));''', 'nextRoom count')
    t = rep_once(t, 'const firstWave=room<2?count:Math.max(3,Math.ceil(count*.55));',
                 'const firstWave=room<2?count:Math.max(3,Math.ceil(count*_cp.firstWaveFrac));\n      const _squadPlan=nsSquadPlan(kinds,count,room);', 'nextRoom firstWave & squadPlan')
    t = rep_once(t, 'const kind=kinds[Math.floor(Math.random()*kinds.length)];',
                 'const kind=_squadPlan[i];', 'nextRoom kind from squadPlan')
    t = rep_once(t, 'if(g.waveQueue.length)g.waveT=g.extreme?1.5:2.4;',
                 'if(g.waveQueue.length)g.waveT=_cp.waveT;', 'nextRoom waveT')
    t = rep_once(t, "    if(g.hazardSpawnT===undefined)g.hazardSpawnT=99;" if False else '  g.hazardSpawnT=g.extreme?rnd(2.2,3.4):rnd(3.4,5.2);',
                 '  g.hazardSpawnT=rnd(nsDiffProfile().hazGapMin*.8,nsDiffProfile().hazGapMax*.8);', 'nextRoom initial hazardT')
    t = rep_once(t, 'g.waveGap=g.extreme?.68:1.0;', 'g.waveGap=g.extreme?.62:(difficulty===\'medium\'?.8:1.0);', 'gauntlet waveGap')
    t = rep_once(t, "(difficulty==='medium'&&room>=4?1:0)", "(difficulty==='medium'?1:0)", 'elite medium bonus')

    # 掩体布置进入中圈（r 7.5–15.5 而非外圈 10–21），加入间距约束与适度斜向角度形成交叉射界
    t = rep_once(t, '''    if(!sceneStructuralCover(room,'combat')){
      if(room>=3){const oc=Math.min(6,2+Math.floor(room/3));for(let i=0;i<oc;i++)spawnPillarAt(rnd(0,TAU),rnd(9,21))}
      if(room>=3){const wc=Math.min(3,1+Math.floor(room/4));
        for(let i=0;i<wc;i++){
          let wx=0,wz=0,ok=false;
          for(let t=0;t<8&&!ok;t++){
            const a=rnd(0,TAU),d=rnd(10,20);wx=Math.cos(a)*d;wz=Math.sin(a)*d;ok=true;
            for(const o of obstacles)if(Math.hypot(o.position.x-wx,o.position.z-wz)<5){ok=false;break}
          }
          if(ok)spawnWall(wx,wz,0);
        }
      }
    }''', '''    if(!sceneStructuralCover(room,'combat')){
      if(room>=3){
        const oc=Math.min(5,1+Math.floor(room/3));
        for(let i=0;i<oc;i++){
          let px=0,pz=0,ok=false;
          for(let tr=0;tr<10&&!ok;tr++){
            const a=i/oc*TAU+rnd(-.3,.3),d=rnd(7.8,14.5);px=Math.cos(a)*d;pz=Math.sin(a)*d;ok=true;
            for(const o of obstacles)if(Math.hypot(o.position.x-px,o.position.z-pz)<4.8){ok=false;break}
          }
          if(ok)spawnPillarAt(Math.atan2(pz,px),Math.hypot(px,pz));
        }
      }
      if(room>=3){const wc=Math.min(3,1+Math.floor(room/4));
        for(let i=0;i<wc;i++){
          let wx=0,wz=0,ok=false;
          for(let tr=0;tr<10&&!ok;tr++){
            const a=(i+0.5)/wc*TAU+rnd(-.35,.35),d=rnd(9,15.5);wx=Math.cos(a)*d;wz=Math.sin(a)*d;ok=true;
            for(const o of obstacles)if(Math.hypot(o.position.x-wx,o.position.z-wz)<5){ok=false;break}
          }
          if(ok)spawnWall(wx,wz,rnd(-.55,.55));
        }
      }
    }''', 'nextRoom tactical cover placement')

    t = rep_once(t, '''dmg:(kind==='charger'?1:(k.dmg||1)+(function(){
      if(difficulty!=='extreme')return 0;
      // 极限：远程/自爆/Boss 全程 +1；第 5 关起重装/炮台/织网者也 +1
      if(kind==='boss'||kind==='bomber'||kind==='sniper'||kind==='core')return 1;
      // B44：射手前期不再 +1 伤害（8 关后才加），避免极限前中期被两发秒
      if(kind==='shooter')return game.room>=8?1:0;
      if(game.room>=5&&(kind==='tank'||kind==='weaver'||kind==='charger'))return 1;
      return 0;
    })())''', "dmg:(kind==='charger'?1:(k.dmg||1)+nsEnemyDmgBonus(kind,game.room||1))", 'dmg bonus IIFE')
    t = rep_once(t, "const coinN=(difficulty==='extreme'?2:difficulty==='medium'?4:5)", "const coinN=(difficulty==='extreme'?2:difficulty==='medium'?3:5)", 'coin economy tiers')

    # ---------- 14b. 二元 g.extreme 分支改为三档 nsDiffVal（Medium 独立行为梯度） ----------
    t = rep_once(t, 'const lead=g.extreme?.42:.3;', 'const lead=nsDiffVal(.3,.42,.36);', 'bomber lead')
    t = rep_once(t, 'e.fuse=g.extreme?.55:.8;if(typeof b60Fuse===\'function\')b60Fuse(e,g.extreme?3.9:3.4,e.fuse,e.col);',
                 "e.fuse=nsDiffVal(.8,.55,.66);if(typeof b60Fuse==='function')b60Fuse(e,nsDiffVal(3.4,3.9,3.6),e.fuse,e.col);", 'bomber fuse & warn r')
    t = rep_once(t, 'const bRad=g.extreme?3.9:3.4;', 'const bRad=nsDiffVal(3.4,3.9,3.6);', 'bomber bRad')
    t = rep_once(t, 'vx:Math.cos(a)*(g.extreme?10.5:8.5),vz:Math.sin(a)*(g.extreme?10.5:8.5)',
                 'vx:Math.cos(a)*nsDiffVal(8.5,10.5,9.5),vz:Math.sin(a)*nsDiffVal(8.5,10.5,9.5)', 'bomber subbullet spd')
    t = rep_once(t, 'e.cd=g.extreme?2.7:3.4;e.tele=.4;', 'e.cd=nsDiffVal(3.4,2.7,3.05);e.tele=.4;', 'mortar cd')
    t = rep_once(t, 'const lead=g.extreme?.85:.65;', 'const lead=nsDiffVal(.65,.85,.74);', 'mortar lead')
    t = rep_once(t, 'const R=g.extreme?3.0:2.75,dl=g.extreme?.92:1.1;', 'const R=nsDiffVal(2.75,3.0,2.88),dl=nsDiffVal(1.1,.92,1.0);', 'mortar R & delay')
    t = rep_once(t, 'e.chargeCd=g.extreme?2.7:3.3;e.cd=1.25;e.recoverT=.5;', 'e.chargeCd=nsDiffVal(3.3,2.7,3.0);e.cd=1.25;e.recoverT=.5;', 'charger end cd')
    t = rep_once(t, 'const na=oa+da*(g.extreme?.38:.3);', 'const na=oa+da*nsDiffVal(.3,.38,.34);', 'charger correct')
    t = rep_once(t, 'e.charge=g.extreme?.44:.42;e.cwind=g.extreme?.52:.62;', 'e.charge=nsDiffVal(.42,.44,.43);e.cwind=nsDiffVal(.62,.52,.57);', 'charger cwind')
    t = rep_once(t, 'e.cd=1.25;e.chargeCd=g.extreme?2.7:3.3;', 'e.cd=1.25;e.chargeCd=nsDiffVal(3.3,2.7,3.0);', 'charger start cd')
    t = rep_once(t, 'fireEnemyShot(e,e.telAng+(e.volley-2)*(g.extreme?.1:.08),DP.shooterSpd,1,1);',
                 'fireEnemyShot(e,e.telAng+(e.volley-2)*nsDiffVal(.08,.1,.09),DP.shooterSpd,1,1);', 'shooter spread')

    t = rep_once(t, 'const baseIv=g.extreme?.65:1.2;', 'const baseIv=nsDiffProfile().baseIv;', 'hurt iframe profile')
    t = rep_once(t, 'g.actNext = g.actMechT + (g.extreme ? 8.6 : 11.6) + rnd(-1.2, 1.2);', 'g.actNext = g.actMechT + nsDiffProfile().actGap + rnd(-1.2, 1.2);', 'act mechanic gap profile')
    t = rep_once(t, 'e.telAng=Math.atan2(dz+(g.extreme?_tvz*8:0),dx+(g.extreme?_tvx*8:0));',
                 'e.telAng=Math.atan2(dz+nsDiffVal(0,8,4.5)*_tvz,dx+nsDiffVal(0,8,4.5)*_tvx);', 'shooter predictive aim tier')
    t = rep_once(t, 'e.telAng=Math.atan2(dz+(g.extreme?_tvz*12:0),dx+(g.extreme?_tvx*12:0));',
                 'e.telAng=Math.atan2(dz+nsDiffVal(0,12,7)*_tvz,dx+nsDiffVal(0,12,7)*_tvx);', 'sniper predictive aim tier')
    t = rep_once(t, "const healEvery=()=>difficulty==='extreme'?4:difficulty==='medium'?2:1;",
                 "const healEvery=()=>nsDiffProfile().healEvery;", 'healEvery 3 tiers')


    # ---------- 15. 视觉：玩家过曝收敛 + 柱底亮青大圈压暗 ----------
    t = rep_once(t, 'emissiveIntensity:2.5,roughness:.28,metalness:.5', 'emissiveIntensity:1.6,roughness:.28,metalness:.5', 'player trim bloom')
    t = rep_once(t, 'M.trim.emissive.setHex(sk.e);M.trim.emissiveIntensity=2.6;',
                 'M.trim.emissive.setHex(sk.e);M.trim.emissiveIntensity=1.7;', 'applyPalette trim emissive')
    t = rep_once(t, 'player.userData.glow.intensity=g.inv>0?16:7;', 'player.userData.glow.intensity=g.inv>0?8:3.5;', 'player glow pointlight')
    t = rep_once(t, 'o.userData.ring.material.opacity=Math.max(.2,.7+.1*Math.sin(t*3+o.position.z));',
                 'o.userData.ring.material.opacity=Math.max(.08,.16+.05*Math.sin(t*3+o.position.z));', 'pillar ground ring dim')

    # ---------- 16. 红弹光晕贴图：加强外描边对比、收敛外晕以减少高密度粉色雾噪 ----------
    t = rep_once(t, "gGlow.addColorStop(0, 'rgba(255,26,64,0.44)');", "gGlow.addColorStop(0, 'rgba(255,26,64,0.34)');", 'halo outer glow soften')
    t = rep_once(t, "  x.fillStyle = 'rgba(30,3,11,0.95)';\n  x.beginPath(); x.arc(cx, cy, 44, 0, Math.PI * 2); x.fill();",
                 "  x.fillStyle = 'rgba(16,1,6,0.98)';\n  x.beginPath(); x.arc(cx, cy, 45.5, 0, Math.PI * 2); x.fill();", 'halo dark rim stronger')

    # ---------- 17. 托管生存开局完整状态卫生（保留 grace=1.4 无敌与局内正常 hitStop） ----------
    t = rep_once(t, '\n    g.grace = 1.4;\n',
                 '''
    g.grace = 1.4;
    /* NEW6 INTERNAL ONLY：固定场标记与完整玩家运动/翻滚/开火计时重置，保留 grace 出生无敌 */
    g.fixedArena = true; g.freeze = 0; g.rollT = 0; g.rollCd = 0; g.fireT = 0;
    g.rdx = 0; g.rdz = 0; g.pvx = 0; g.pvz = 0; g.roomTime = 0; g.deploySeq = 0;
    try { if (player && player.userData) player.userData._ghostT = 0; } catch (e) {}
''', 'survival clearDynamicArena full state reset')
    t = rep_once(t, '      clearInput();\n      paused = false;\n      renderHudBox(true);',
                 '''      clearInput();
      try { hitStop = 0; acc = 0; } catch (e) {}
      if (game) game.fixedArena = true;
      paused = false;
      renderHudBox(true);''', 'survival launch hitStop/acc hygiene')
    # 托管回流菜单时清除 game 上的固定生存标记，避免 nsIsFixedSurvival(旧game) 在菜单里滞留 true
    t = rep_once(t, '      H.running = false; H.ended = false; H.screen = \'idle\';\n      hideBuiltinPanels();',
                 '      H.running = false; H.ended = false; H.screen = \'idle\';\n      try { if (typeof game !== \'undefined\' && game) game.fixedArena = false; } catch (e) {}\n      hideBuiltinPanels();',
                 'survival return clears fixedArena flag')

    # ---------- 19. r5 补充：可见性暂停同步与层级、生存教程定时守卫、卡片插画解码预热 ----------
    t = rep_once(t, '#paused{position:absolute;inset:0;z-index:30;',
                 '#paused{position:absolute;inset:0;z-index:65;',
                 'paused modal z-index 30->65 (below #settings:70, above nsmenu/scrims/toast)')

    t = rep_once(t,
                 "document.addEventListener('visibilitychange',()=>{last=0;acc=0;perfLast=0;perfSamples.length=0;if(document.hidden){keys={};mouseDown=false;if(paused===false&&state==='play'){paused=true;$('paused').style.display='flex'}}});",
                 "document.addEventListener('visibilitychange',()=>{last=0;acc=0;perfLast=0;perfSamples.length=0;"
                 "if(document.hidden){keys={};mouseDown=false;"
                 "if(paused===false&&state==='play'){"
                 "window.__NS_VIS_PAUSE__=true;"
                 "if(typeof b66SetPaused==='function')b66SetPaused(true);else{paused=true;$('paused').style.display='flex';}"
                 "var pi=$('pinfo');if(pi)pi.textContent='已切出窗口或标签页 · 已自动安全暂停（进度保留，按 ESC 或点 ▶ RESUME 继续）';"
                 "}}else if(window.__NS_VIS_PAUSE__&&paused&&state==='play'){"
                 "$('paused').style.display='flex';"
                 "}});",
                 'visibilitychange pause uses b66SetPaused sync + clear reason hint (no unfair auto-resume)')

    t = rep_once(t,
                 "if(state==='play'&&game&&game.room===1&&!game.over&&!game.pvp)introStart();",
                 "if(state==='play'&&game&&game.room===1&&!game.over&&!game.pvp&&!game.fixedArena)introStart();",
                 'newRun 650ms introStart timer skips fixed survival arena')

    t = rep_once(t,
                 "  function renderScreen(opts) {\n    opts = opts || {};",
                 "  function nsWarmMenuArt() {\n"
                 "    var imgs = view.querySelectorAll('.n6-mcard img');\n"
                 "    for (var i = 0; i < imgs.length; i++) {\n"
                 "      try { if (imgs[i].decode) imgs[i].decode().catch(function () {}); } catch (e) {}\n"
                 "    }\n"
                 "  }\n"
                 "  function renderScreen(opts) {\n    opts = opts || {};",
                 'add nsWarmMenuArt helper for async img.decode warm-up')
    t = rep_once(t,
                 "    if (ui.screen === 'modes') syncCfgUI();",
                 "    if (ui.screen === 'modes') { syncCfgUI(); nsWarmMenuArt(); }",
                 'renderScreen warms card image decode on modes screen')

    # ---------- 18. 注入运行时模块与 INTERNAL ONLY 标记 ----------
    mod_html = '\n'.join('<script>\n' + m + '\n</script>\n' for m in mods)
    anchor = '<div id="nsMenu"'
    if t.count(anchor) != 1:
        raise SystemExit('nsMenu div anchor missing')
    badge = (
        '<meta name="ns-build-tag" content="INTERNAL ONLY">\n'
        '<script>window.__NS_INTERNAL__ = "INTERNAL ONLY";</script>\n'
    )
    t = t.replace('</head>', badge + '</head>', 1)
    if RECORD:
        PATCH_LOG.append({'label': 'INTERNAL ONLY meta & global flag in head', 'kind': 'inject',
                          'anchor': '</head>', 'line': _line_of(t, t.index('ns-build-tag')),
                          'before': '</head>', 'after': badge + '</head>'})
    badge_html = (
        '<div id="nsInternalOnlyBadge" aria-hidden="true" style="position:fixed;top:3px;left:50%;'
        'transform:translateX(-50%);z-index:99999;pointer-events:none;font:700 10px/1.4 monospace;'
        'letter-spacing:2px;color:#ffdf6b;background:rgba(40,22,2,.82);border:1px solid rgba(255,200,60,.45);'
        'padding:1px 10px;border-radius:3px;">INTERNAL ONLY</div>\n'
    )
    t = t.replace(anchor, badge_html + mod_html + anchor, 1)
    if RECORD:
        PATCH_LOG.append({'label': 'INTERNAL ONLY DOM badge + 5 runtime modules injection', 'kind': 'module_inject',
                          'anchor': anchor, 'line': _line_of(t, t.index('<div id="nsInternalOnlyBadge"')),
                          'before': anchor, 'after_note': 'badge div + 5 <script> blocks (src/*.js) before ' + anchor,
                          'modules': ['gameplay_core.js', 'inst_render.js', 'obstacle_opt.js', 'env_player_opt.js', 'shader_warmup.js']})
    return t


def main():
    b = open(BASE, 'rb').read()
    bsha = sha256(b)
    if bsha != BASE_SHA:
        raise SystemExit('baseline sha mismatch: %s' % bsha)
    base = b.decode('utf-8')
    mods = []
    for fn in ['gameplay_core.js', 'inst_render.js', 'obstacle_opt.js', 'env_player_opt.js', 'shader_warmup.js']:
        mods.append(io.open(os.path.join(HERE, 'src', fn), encoding='utf-8').read())

    import json
    global RECORD, PATCH_LOG
    PATCH_LOG = []
    RECORD = True
    html1 = build_once(base, mods)
    RECORD = False
    log_copy = list(PATCH_LOG)
    html2 = build_once(base, mods)
    assert html1 == html2, 'non-deterministic build'
    # compute exact line numbers in final HTML and validate each 'before' is absent or replaced
    for item in log_copy:
        if item.get('before'):
            # line in final html: find after snippet (first 50 chars) or anchor
            after_key = item.get('after') or item.get('anchor')
            pos = html1.find(after_key[:60]) if after_key else -1
            if pos < 0 and item.get('anchor'):
                pos = html1.find(item['anchor'][:40])
            item['final_html_line'] = _line_of(html1, pos) if pos >= 0 else None
            item['base_html_line'] = _line_of(base, base.index(item['before'][:60])) if item['before'][:60] in base else item.get('line')
        item.pop('after_note', None)
    audit_path = os.path.join(HERE, '测试脚本', '日志', 'build_patch_audit.json')
    os.makedirs(os.path.dirname(audit_path), exist_ok=True)
    with open(audit_path, 'w', encoding='utf-8') as af:
        json.dump({'version': BUILD_VERSION, 'base_sha256': bsha,
                   'modules': [{'file': fn, 'chars': len(m)} for fn, m in zip(
                       ['gameplay_core.js', 'inst_render.js', 'obstacle_opt.js', 'env_player_opt.js', 'shader_warmup.js'], mods)],
                   'patchCount': len(log_copy), 'patches': log_copy}, af, ensure_ascii=False, indent=2)
    print('patch audit log:', audit_path, 'patches:', len(log_copy))
    raw = html1.encode('utf-8')
    with open(OUT, 'wb') as f:
        f.write(raw)
    print('out:', OUT, 'bytes:', len(raw), 'sha256:', sha256(raw))

    # syntax check every inline <script> block with node --check
    import re
    blocks = re.findall(r'<script>([\s\S]*?)</script>', html1)
    checked = 0
    for i, blk in enumerate(blocks):
        if not blk.strip():
            continue
        with tempfile.NamedTemporaryFile('w', suffix='.js', delete=False, encoding='utf-8') as tf:
            tf.write(blk)
            name = tf.name
        r = subprocess.run(['node', '--check', name], capture_output=True, text=True)
        os.unlink(name)
        if r.returncode != 0:
            raise SystemExit('node --check failed on inline script #%d: %s' % (i, r.stderr[-800:]))
        checked += 1
    print('node --check passed on %d inline script blocks' % checked)


if __name__ == '__main__':
    main()
