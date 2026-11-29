const fs = require("node:fs/promises");
const path = require("node:path");
const assert = require("node:assert/strict");
const { createHash } = require("node:crypto");
const { appOrigin: origin, baseline, baselineOutput, cdpOrigin } = require("./config.cjs");
const output = baselineOutput();
const password = process.env.MOBILE_BASELINE_PASSWORD;
const student = "/students/mobilebaseline00000000001";
const redStudent = "/students/mobilebaseline00000000002";
const sizes = [[320,568],[375,667],[390,844],[430,932],[768,1024],[1023,768],[1024,768],[1025,768],[1440,900]];
const regular = [[320,568],[390,844],[768,1024],[1440,900]];
const dialogs = [[320,568],[390,844],[1440,900]];
const everyWidth = new Set(["landing", "sign-in", "dashboard", "navbar-open"]);
const delay = (ms) => new Promise((ok) => setTimeout(ok, ms));
const evidence = [];
const failures = [];
const only = new Set(process.argv.slice(2));
let socket, seq = 0;
const pending = new Map();

async function command(method, params={}) {
    const id = ++seq;
    return new Promise((resolve, reject) => {
        const timer = setTimeout(() => {
            pending.delete(id);
            reject(new Error("CDP timed out: " + method));
        }, 25000);
        pending.set(id, ({error, result}) => {
            clearTimeout(timer);
            if (error) reject(new Error(method + ": " + error.message));
            else resolve(result);
        });
        socket.send(JSON.stringify({ id, method, params }));
    });
}

async function run(expression) {
    const result = await command("Runtime.evaluate", { expression, returnByValue:true, awaitPromise:true });
    if (result.exceptionDetails) return undefined;
    return result.result.value;
}

function evaluate(fn, ...args) {
    return run("(" + fn + ")(" + args.map((a) => JSON.stringify(a)).join(",") + ")");
}

async function waitFor(fn, args, label, timeout=17000) {
    const until = Date.now() + timeout;
    while (Date.now() < until) {
        if (await evaluate(fn, ...args)) return;
        await delay(140);
    }
    throw new Error("Missing expected state: " + label);
}

async function go(route, expected=route.split("?")[0]) {
    const desired = origin + route;
    const result = await command("Page.navigate", { url:desired });
    if (result.errorText) throw new Error(result.errorText);
    await waitFor((appOrigin, after) => location.origin === appOrigin &&
        document.readyState !== "loading" && location.pathname === after, [origin, expected], expected);
    await run("document.fonts.ready.then(() => true)");
}

const visibleText = (selector, query) => [...document.querySelectorAll(selector)].some((el) =>
    el.getClientRects().length && ((el.textContent || "") + " " + (el.getAttribute("aria-label") || "")).includes(query));
async function expectText(selector, text) {
    await waitFor(visibleText,[selector,text],text);
}
async function press(selector, text) {
    await expectText(selector, text);
    await evaluate((s, t) => {
        const el = [...document.querySelectorAll(s)].find((candidate) =>
            candidate.getClientRects().length && ((candidate.textContent || "") + " " + (candidate.getAttribute("aria-label") || "")).includes(t));
        el.click();
    }, selector, text);
}
async function scrollHeading(text) {
    await expectText("h1,h2,h3",text);
    await evaluate((t) => {
        const el = [...document.querySelectorAll("h1,h2,h3")].find((node) => node.getClientRects().length && node.textContent.includes(t));
        if (el.getBoundingClientRect().top > 240) el.scrollIntoView({block:"center"});
    },text);
}
async function login(alias) {
    await command("Storage.clearDataForOrigin", { origin, storageTypes: "all" });
    await go("/signin");
    await waitFor(() => document.querySelectorAll("input[type=email],input[type=password]").length === 2, [], "sign-in form");
    await delay(500);
    await evaluate((appOrigin, email, pass) => {
        if (location.origin !== appOrigin || location.pathname !== "/signin") return;
        for (const [selector,value] of [["input[type=email]",email],["input[type=password]",pass]]) {
            const input = document.querySelector(selector);
            Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,"value").set.call(input,value);
            input.dispatchEvent(new Event("input",{bubbles:true}));
        }
    }, origin, alias+"@example.invalid", password);
    await evaluate(() => document.querySelector("button[type=submit]").click());
    await waitFor(() => ["/dashboard","/teacher-profile","/school-setup"].includes(location.pathname), [], "authenticated route", 30000);
}
async function file(name) {
    const {root} = await command("DOM.getDocument");
    const {nodeId} = await command("DOM.querySelector",{nodeId:root.nodeId,selector:"input[type=file]"});
    assert(nodeId, "file input");
    await command("DOM.setFileInputFiles",{nodeId,files:[path.join(output,name)]});
}
async function width(heightWidth) {
    const [width,height] = heightWidth;
    const mobile = width <= 768;
    await command("Emulation.setDeviceMetricsOverride",{width,height,deviceScaleFactor:1,mobile,screenWidth:width,screenHeight:height});
    await command("Emulation.setTouchEmulationEnabled",{enabled:mobile,maxTouchPoints:1});
}
async function capture(name, role, route, action, dimensions=regular, expected) {
    if (only.size && !only.has(name)) return;
    if (everyWidth.has(name) && name !== "navbar-open") dimensions=sizes;
    for (const [w,h] of dimensions) {
        try {
            await width([w,h]);
            await go(route,expected);
            await new Promise((resolve) => setTimeout(resolve,450));
            if (action) await action();
            await run("document.fonts.ready.then(() => true)");
            if (name !== "students-loading") {
                await run("Promise.race([Promise.allSettled(document.getAnimations().filter(a => Number.isFinite(a.effect.getComputedTiming().endTime)).map(a => a.finished)), new Promise(resolve => setTimeout(resolve, 1250))])");
                await delay(320);
            } else {
                await waitFor(() => !!document.querySelector('[role=status][aria-label="กำลังโหลดหน้านักเรียน"]'),[],"route loading indicator");
            }
            const m = await evaluate(() => {
                // Hide only the framework's dev toolbar. Product DOM and CSS are left as served.
                const inspector = document.querySelector("nextjs-portal");
                if (inspector) inspector.style.setProperty("display","none","important");
                const button = (label) => [...document.querySelectorAll("button")].find((el) =>
                    el.getClientRects().length && ((el.getAttribute("aria-label")||"") + (el.textContent||"")).includes(label));
                const nav = document.querySelector("nav");
                const modal = document.querySelector("[aria-modal=true]");
                const rect = (el) => {
                    if (!el) return null;
                    const {x,y,width,height} = el.getBoundingClientRect();
                    return [x,y,width,height].map((p) => Math.round(p));
                };
                const badImageCount = [...document.images].filter((el)=>el.complete && !el.naturalWidth &&
                    el.getBoundingClientRect().width > 0 && el.getBoundingClientRect().top < window.innerHeight).length;
                return { outer: [innerWidth, innerHeight], docWidth:document.documentElement.scrollWidth,
                    viewportWidth:visualViewport.width, scrollY:Math.round(scrollY), nav:rect(nav), modal:rect(modal),
                    close:rect(modal?.querySelector("button[aria-label*=ปิด]")), badImageCount,
                    focusInsideModal:modal ? modal.contains(document.activeElement) : null,
                    mobileNav:rect(button("เมนูหลัก")), desktopNav:rect(button("เมนูบัญชี")) };
            });
            const shot = await command("Page.captureScreenshot",{format:"png",captureBeyondViewport:false});
            const filename = name+"-"+w+"x"+h+".png";
            const png = Buffer.from(shot.data, "base64");
            await fs.writeFile(path.join(output, filename), png);
            const safeRoute = (name === "students-loading" ? "/students" : route).replaceAll(/mobilebaseline\d+/g,"[id]").replace(/\/invite\/(admin\/)?invalid-fixture-token/,"/invite/$1[token]");
            evidence.push({name,filename,role,route:safeRoute,width:w,height:h, ...m,
                sha256: createHash("sha256").update(png).digest("hex")});
            console.log(filename, m.docWidth === w ? "" : "document width "+m.docWidth, m.badImageCount ? "image errors "+m.badImageCount : "");
        } catch (error) {
            failures.push({name,width:w,height:h,error:error.message});
            console.log("FAILED",name,w,error.message);
        } finally {
            if (name === "students-loading") await command("Network.emulateNetworkConditions",
                {offline:false,latency:0,downloadThroughput:-1,uploadThroughput:-1});
        }
    }
}

async function main() {
    if (!password) throw new Error("Set the fixture password only in the process environment.");
    const info = await (await fetch(cdpOrigin+"/json/version")).json();
    const tab = await (await fetch(cdpOrigin+"/json/new?about:blank",{method:"PUT"})).json();
    const debuggerUrl = new URL(tab.webSocketDebuggerUrl);
    assert.equal(debuggerUrl.origin, "ws://127.0.0.1:48318");
    socket = new WebSocket(debuggerUrl);
    socket.addEventListener("message",({data})=>{
        const msg=JSON.parse(data);
        const handler=pending.get(msg.id);
        if (handler) { pending.delete(msg.id); handler(msg); }
    });
    await new Promise((resolve,reject)=>{socket.addEventListener("open",resolve,{once:true});socket.addEventListener("error",reject,{once:true});});
    for (const method of ["Page.enable","Runtime.enable","DOM.enable","Network.enable"]) await command(method);
    const key = (s,t) => () => expectText(s,t);
    const careTab = async (name,button) => {
        await press("[role=tab]",name);
        await press("button",button);
        await waitFor(() => !!document.querySelector("[aria-modal=true]"),[],"care dialog");
    };
    const stage = async (role, task) => {
        try {
            await width([390,844]);
            if (role) await login(role);
            await task();
        } catch (error) {
            failures.push({role,error:error.message});
            console.log("ROLE FAILED",role,error.message);
        }
    };
    if (!only.size || ["landing","sign-in","forgot-password","reset-missing","invite-invalid","admin-invite-invalid","not-found"].some((s)=>only.has(s))) {
        await stage(null,async () => {
            await capture("landing","public","/", key("h1","ระบบดูแล"));
            await capture("sign-in","public","/signin",async()=>waitFor(()=>!!document.querySelector("input[type=password]"),[],"signin"));
            await capture("forgot-password","public","/forgot-password",key("input[type=email]",""));
            await capture("reset-missing","public","/reset-password",key("h3","ลิงก์ไม่ถูกต้อง"),dialogs);
            await capture("invite-invalid","invite","/invite/invalid-fixture-token",key("h1","ลิงก์ไม่ถูกต้อง"),dialogs);
            await capture("admin-invite-invalid","invite","/invite/admin/invalid-fixture-token",key("h1","ลิงก์ไม่ถูกต้อง"),dialogs);
            await capture("not-found","public","/mobile-baseline-not-found",key("h2","ไม่พบหน้าที่ต้องการ"),[[390,844]]);
        });
    }
    if (!only.size || ["dashboard","navbar-open","student-list","student-profile","assessment-history","help","activity","counseling","home-visit","teacher-referral","hospital-referral","analytics","import-preview","import-error","teacher-skill","settings","students-loading"].some((s)=>only.has(s))) {
        await stage("teacher",async () => {
            const role="class_teacher";
            await capture("dashboard",role,"/dashboard",key("main","ครูตัวอย่าง"));
            await capture("navbar-open",role,"/dashboard",async()=>press("button","เปิดเมนูหลัก"),sizes.filter(([w])=>w<1024));
            await capture("student-list",role,"/students",key("main","สังเคราะห์หนึ่ง"));
            await capture("students-loading",role,"/dashboard",async()=>{
                await press("button","เปิดเมนูหลัก");
                await command("Network.emulateNetworkConditions",{offline:false,latency:1800,downloadThroughput:18000,uploadThroughput:15000});
                await press("a","นักเรียนของฉัน");
            },[[390,844]]);
            await capture("student-profile",role,student,key("main","สังเคราะห์หนึ่ง"));
            await capture("assessment-history",role,student,()=>scrollHeading("ประวัติการคัดกรอง"));
            await capture("help",role,student+"/help",key("main","ใบงาน"));
            await capture("activity",role,student+"/help/start",key("main","กิจกรรม"));
            await capture("counseling",role,student,()=>careTab("บันทึกการพูดคุย","เพิ่มบันทึกการให้คำปรึกษา"),dialogs);
            await capture("home-visit",role,student,()=>careTab("เยี่ยมบ้าน","เพิ่มบันทึกการเยี่ยมบ้าน"),dialogs);
            await capture("teacher-referral",role,student,async()=>{
                await press("button","ส่งต่อให้ครูนางฟ้าดูแล");
                await waitFor(()=>!!document.querySelector("[aria-modal=true]"),[],"teacher referral dialog");
            },dialogs);
            await capture("hospital-referral",role,redStudent,async()=>{
                await press("button","ส่งต่อโรงพยาบาล");
                await waitFor(()=>!!document.querySelector("[aria-modal=true]"),[],"hospital referral dialog");
            },dialogs);
            await capture("analytics",role,"/analytics",key("main","สรุป"));
            await capture("import-preview",role,"/students/import",async()=>{
                await file("synthetic-import.xlsx");
                await expectText("main","สังเคราะห์สี่");
                const row = await evaluate(()=>[...document.querySelectorAll("td")].find((el)=>el.textContent.includes("สังเคราะห์สี่"))?.getBoundingClientRect().top ?? 0);
                if (row > 550) await evaluate(()=>document.querySelector("table")?.scrollIntoView({block:"center"}));
            });
            await capture("import-error",role,"/students/import",async()=>{
                await fs.writeFile(path.join(output,"invalid-fixture.txt"),"Synthetic invalid upload.");
                await file("invalid-fixture.txt");
                await expectText("[aria-modal=true]","อัปโหลดไฟล์ไม่สำเร็จ");
            },dialogs);
            await capture("teacher-skill",role,"/teachers/skill",key("h1","อัพสกิล"),[[390,844]]);
            await capture("settings",role,"/settings",key("h1","ตั้งค่าบัญชี"),[[390,844],[1440,900]]);
        });
    }
    if (!only.size || ["empty-students","school-management","teacher-management","secondary-school","system-center","system-invites","system-legacy-users","system-legacy-data","onboarding-profile"].some((s)=>only.has(s))) {
        if (!only.size || only.has("empty-students")) await stage("other",()=>capture("empty-students","class_teacher","/students",key("main","นักเรียน"),[[390,844]]));
        if (!only.size || only.has("school-management") || only.has("teacher-management")) await stage("school",async()=>{
            await capture("school-management","school_admin primary","/school/classes",key("h1","จัดการครูในระบบ"));
            await capture("teacher-management","school_admin primary","/teachers/add",key("h1","จัดการครู"));
        });
        if (!only.size || only.has("secondary-school")) await stage("secondary",()=>capture("secondary-school","school_admin non-primary","/school/classes",key("main","อ่านอย่างเดียว"),[[390,844]]));
        if (!only.size || ["system-center","system-invites","system-legacy-users","system-legacy-data"].some((s)=>only.has(s))) await stage("system",async()=>{
            await capture("system-center","system_admin","/admin/system",key("h1","ศูนย์ดูแลระบบ"));
            await capture("system-invites","system_admin","/admin/invites",key("main","เชิญ"),[[390,844],[1440,900]]);
            await capture("system-legacy-users","system_admin","/admin/users",key("h1","ศูนย์ดูแลระบบ"),[[390,844]],"/admin/system");
            await capture("system-legacy-data","system_admin","/admin/data-management",key("h1","ศูนย์ดูแลระบบ"),[[390,844]],"/admin/system");
        });
        if (!only.size || only.has("onboarding-profile")) await stage("onboarding",()=>capture("onboarding-profile","class_teacher onboarding","/teacher-profile",key("main","ข้อมูล"),[[390,844]]));
    }
    const manifest = path.join(output,"manifest.json");
    let previous;
    if (only.size) {
        try { previous = JSON.parse(await fs.readFile(manifest,"utf8")); } catch (error) { if (error.code !== "ENOENT") throw error; }
    }
    await fs.writeFile(manifest,JSON.stringify({ baseline,
        browser:info.Browser, protocol:info["Protocol-Version"], scale:1, evidence:[
            ...(previous?.evidence.filter((e)=>!only.has(e.name))||[]), ...evidence],
        failures:[...(previous?.failures.filter((f)=>f.name && !only.has(f.name))||[]),...failures]},null,2));
    await fetch(cdpOrigin+"/json/close/"+tab.id);
    socket.close();
    if (failures.length || !evidence.length) process.exitCode = 1;
}
main().catch((err)=>{console.error(err.message);socket?.close();process.exitCode=1;});
