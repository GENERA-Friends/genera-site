/* Google Analytics 4, loaded only after the visitor accepts cookies (PDPA).
   app.js reports page views and actions through window.genera_track(name, params).
   Never send names, phone numbers or booking codes: GA must not receive personal data. */
(function(){
  const ID=(window.GENERA_ANALYTICS||{}).gaId||"", KEY="genera-consent";
  let started=false;
  window.genera_track=function(){};
  if(!ID)return;

  const get=()=>{try{return localStorage.getItem(KEY);}catch(e){return null;}};
  const set=v=>{try{localStorage.setItem(KEY,v);}catch(e){}};

  function start(){
    if(started)return;started=true;
    window.dataLayer=window.dataLayer||[];
    window.gtag=function(){window.dataLayer.push(arguments);};
    gtag("js",new Date());
    gtag("config",ID,{send_page_view:false}); // app.js sends page views itself (hash routes)
    const s=document.createElement("script");s.async=true;s.src="https://www.googletagmanager.com/gtag/js?id="+encodeURIComponent(ID);
    document.head.appendChild(s);
    window.genera_track=(name,params)=>gtag("event",name,params||{});
    window.genera_track("page_view",{page_title:document.title,page_location:location.href});
  }

  const TXT={
    th:{msg:"เว็บนี้ใช้คุกกี้ของ Google Analytics เพื่อนับจำนวนผู้เข้าชมและดูว่ากิจกรรมไหนคนสนใจ ไม่เก็บชื่อหรือข้อมูลการจองของคุณ",yes:"ยอมรับ",no:"ไม่ยอมรับ"},
    en:{msg:"This site uses Google Analytics cookies to count visitors and see which activities people look at. It never collects your name or booking details.",yes:"Accept",no:"Decline"}
  };
  function banner(){
    if(document.getElementById("consentBar"))return;
    const t=TXT[document.documentElement.lang==="en"?"en":"th"];
    const el=document.createElement("div");
    el.id="consentBar";el.className="consent";el.setAttribute("role","region");el.setAttribute("aria-label","Cookies");
    el.innerHTML='<p></p><div class="consent-btns"><button type="button" class="btn btn-secondary" data-consent="no"></button><button type="button" class="btn btn-primary" data-consent="yes"></button></div>';
    el.querySelector("p").textContent=t.msg;
    el.querySelector('[data-consent="no"]').textContent=t.no;
    el.querySelector('[data-consent="yes"]').textContent=t.yes;
    el.addEventListener("click",ev=>{const b=ev.target.closest("[data-consent]");if(!b)return;
      set(b.dataset.consent);el.remove();
      if(b.dataset.consent==="yes")start();
      else{ // withdrawing consent: delete GA cookies, reload so the tag is gone
        document.cookie.split(";").map(c=>c.split("=")[0].trim()).filter(n=>n.startsWith("_ga")).forEach(n=>{
          document.cookie=n+"=;max-age=0;path=/";document.cookie=n+"=;max-age=0;path=/;domain="+location.hostname;});
        if(started)location.reload();
      }
    });
    document.body.appendChild(el);
  }
  // footer "Cookies" button reopens the banner so visitors can change their mind
  document.addEventListener("click",ev=>{if(ev.target.closest("[data-cookie]"))banner();});
  const showBtn=()=>{const b=document.getElementById("cookieBtn");if(b)b.hidden=false;};
  document.readyState==="loading"?document.addEventListener("DOMContentLoaded",showBtn):showBtn();

  if(get()==="yes")start();
  else if(get()===null)document.readyState==="loading"?document.addEventListener("DOMContentLoaded",banner):banner();
})();
