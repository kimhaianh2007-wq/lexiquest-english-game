/**
 * LexiQuest Core Application State, API Helper, Auth & Routing
 */
window.LQ = (function () {
  const AVATARS = ["🦊", "🐱", "🐼", "🦁", "🐸", "🦉", "🐉", "🦄", "🤖", "👾"];

  const state = {
    token: localStorage.getItem("lq_token") || "",
    role: localStorage.getItem("lq_role") || "",
    student: null,
    teacher: null,
    lessons: [],
    health: null,
    heartbeatTimer: null,
    currentActivity: "",
    loginTab: "student", // 'student' | 'teacher'
    selectedAvatar: "🦊",
    existingClasses: [],
  };

  function esc(str) {
    return String(str ?? "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  function toast(message, type = "info") {
    const container = document.getElementById("toast-container");
    if (!container) return;
    const colors = {
      info: "bg-slate-900 text-white border-slate-700",
      success: "bg-emerald-600 text-white border-emerald-700",
      error: "bg-rose-600 text-white border-rose-700",
      warning: "bg-amber-500 text-slate-950 border-amber-600",
    };
    const el = document.createElement("div");
    el.className = `px-4 py-3 rounded-xl border-2 font-semibold text-sm shadow-xl anim-pop ${colors[type] || colors.info}`;
    el.textContent = message;
    container.appendChild(el);
    setTimeout(() => {
      el.style.opacity = "0";
      el.style.transition = "opacity 0.25s ease";
      setTimeout(() => el.remove(), 260);
    }, 3400);
  }

  function launchConfetti() {
    const canvas = document.getElementById("confetti-canvas");
    if (!canvas) return;
    canvas.classList.remove("hidden");
    canvas.width = window.innerWidth;
    canvas.height = window.innerHeight;
    const ctx = canvas.getContext("2d");
    const colors = ["#0f766e", "#2563eb", "#7c3aed", "#f59e0b", "#ef4444", "#10b981", "#ec4899"];
    const particles = Array.from({ length: 110 }, () => ({
      x: Math.random() * canvas.width,
      y: -20 - Math.random() * 120,
      w: 7 + Math.random() * 6,
      h: 5 + Math.random() * 8,
      vx: (Math.random() - 0.5) * 6,
      vy: 3 + Math.random() * 5,
      rot: Math.random() * Math.PI * 2,
      vrot: (Math.random() - 0.5) * 0.2,
      color: colors[Math.floor(Math.random() * colors.length)],
    }));

    let frame = 0;
    function step() {
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      particles.forEach((p) => {
        p.x += p.vx;
        p.y += p.vy;
        p.vy += 0.08;
        p.rot += p.vrot;
        ctx.save();
        ctx.translate(p.x, p.y);
        ctx.rotate(p.rot);
        ctx.fillStyle = p.color;
        ctx.fillRect(-p.w / 2, -p.h / 2, p.w, p.h);
        ctx.restore();
      });
      frame++;
      if (frame < 120) {
        requestAnimationFrame(step);
      } else {
        ctx.clearRect(0, 0, canvas.width, canvas.height);
        canvas.classList.add("hidden");
      }
    }
    requestAnimationFrame(step);
  }

  async function api(path, options = {}) {
    const headers = Object.assign({}, options.headers || {});
    if (state.token) {
      headers["Authorization"] = `Bearer ${state.token}`;
    }
    if (options.body && !(options.body instanceof FormData) && !headers["Content-Type"]) {
      headers["Content-Type"] = "application/json";
    }
    const res = await fetch(path, { ...options, headers });
    let data = {};
    const ct = res.headers.get("content-type") || "";
    if (ct.includes("application/json")) {
      data = await res.json();
    } else {
      data = { text: await res.text() };
    }
    if (!res.ok) {
      const err = new Error(data.error || `Lỗi máy chủ (${res.status})`);
      err.status = res.status;
      err.data = data;
      throw err;
    }
    return data;
  }

  function setSession(token, role, userObj) {
    state.token = token;
    state.role = role;
    localStorage.setItem("lq_token", token);
    localStorage.setItem("lq_role", role);
    if (role === "student") {
      state.student = userObj;
      state.teacher = null;
      startHeartbeat();
    } else {
      state.teacher = userObj;
      state.student = null;
      stopHeartbeat();
    }
  }

  function logout() {
    state.token = "";
    state.role = "";
    state.student = null;
    state.teacher = null;
    localStorage.removeItem("lq_token");
    localStorage.removeItem("lq_role");
    stopHeartbeat();
    if (window.TeacherApp && window.TeacherApp.stopAutoRefresh) {
      window.TeacherApp.stopAutoRefresh();
    }
    renderLogin();
  }

  function setActivity(text) {
    state.currentActivity = text;
    if (state.role === "student" && state.token) {
      api("/api/student/heartbeat", {
        method: "POST",
        body: JSON.stringify({ activity: text }),
      }).catch(() => {});
    }
  }

  function startHeartbeat() {
    stopHeartbeat();
    state.heartbeatTimer = setInterval(() => {
      if (state.role === "student" && state.token) {
        api("/api/student/heartbeat", {
          method: "POST",
          body: JSON.stringify({ activity: state.currentActivity }),
        }).catch(() => {});
      }
    }, 25000);
  }

  function stopHeartbeat() {
    if (state.heartbeatTimer) {
      clearInterval(state.heartbeatTimer);
      state.heartbeatTimer = null;
    }
  }

  function formatTimeAgo(seconds) {
    if (seconds == null || seconds > 500000) return "Chưa hoạt động";
    if (seconds < 60) return "Vừa xong";
    if (seconds < 3600) return `${Math.floor(seconds / 60)} phút trước`;
    if (seconds < 86400) return `${Math.floor(seconds / 3600)} giờ trước`;
    return `${Math.floor(seconds / 86400)} ngày trước`;
  }

  // -------------------------------------------------------------------------
  // Login Landing Screen (Simple Student Login + Teacher Login)
  // -------------------------------------------------------------------------
  async function renderLogin() {
    const appEl = document.getElementById("app");
    try {
      const c = await api("/api/auth/student/classes");
      state.existingClasses = c.classes || [];
    } catch (_) {}

    const isStudentTab = state.loginTab === "student";

    appEl.innerHTML = `
      <div class="min-h-screen flex flex-col">
        <!-- Header -->
        <header class="px-5 py-4 flex items-center justify-between max-w-6xl w-full mx-auto">
          <div class="flex items-center gap-3">
            <div class="w-11 h-11 rounded-2xl bg-gradient-to-br from-teal-600 to-emerald-500 text-white flex items-center justify-center text-2xl shadow-md">
              ⚡
            </div>
            <div>
              <div class="font-black text-xl tracking-tight text-slate-900 leading-none">LexiQuest</div>
              <div class="text-xs font-semibold text-teal-700 mt-0.5">Đấu trường Tiếng Anh · 12–15 tuổi</div>
            </div>
          </div>
          <div class="flex items-center gap-2">
            <button id="switch-login-role" class="px-3.5 py-2 rounded-xl text-xs font-bold border-2 ${
              isStudentTab
                ? "border-slate-200 bg-white text-slate-700 hover:border-indigo-400 hover:text-indigo-700"
                : "border-teal-600 bg-teal-50 text-teal-800"
            } transition">
              ${isStudentTab ? "👩‍🏫 Đăng nhập Giáo viên" : "🎒 Quay lại Học sinh"}
            </button>
          </div>
        </header>

        <!-- Main Hero + Auth Card -->
        <main class="flex-1 flex items-center justify-center px-4 py-6">
          <div class="max-w-5xl w-full grid grid-cols-1 lg:grid-cols-12 gap-8 items-center">
            <!-- Left Hero -->
            <div class="lg:col-span-6 space-y-5">
              <div class="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full bg-teal-100 text-teal-800 text-xs font-extrabold tracking-wide uppercase">
                🎮 Học Ngữ Pháp & Từ Vựng Như Chơi Game
              </div>
              <h1 class="text-3xl sm:text-5xl font-black text-slate-900 leading-tight">
                Chinh phục <span class="text-transparent bg-clip-text bg-gradient-to-r from-teal-600 via-blue-600 to-violet-600">Tiếng Anh A2–C1</span> qua từng chặng thử thách!
              </h1>
              <p class="text-slate-600 text-base sm:text-lg leading-relaxed">
                Mỗi bài học gồm <strong>Bí kíp ngữ pháp tương tác</strong> và <strong>10 chặng mini-game</strong> (Quiz tốc độ, Lò biến đổi từ, Ghép thẻ tạo câu, Thám tử bắt lỗi sai, Đấu Boss) giúp nhớ sâu và khắc phục ngay điểm yếu.
              </p>
              <div class="grid grid-cols-3 gap-3 pt-1">
                <div class="bg-white border-2 border-slate-200 rounded-2xl p-3.5 text-center shadow-sm">
                  <div class="text-2xl mb-1">🗺️</div>
                  <div class="font-extrabold text-slate-900 text-sm">10 Chặng / Bài</div>
                  <div class="text-[11px] text-slate-500">Đa dạng kiểu chơi</div>
                </div>
                <div class="bg-white border-2 border-slate-200 rounded-2xl p-3.5 text-center shadow-sm">
                  <div class="text-2xl mb-1">🔥</div>
                  <div class="font-extrabold text-slate-900 text-sm">XP & Combo</div>
                  <div class="text-[11px] text-slate-500">Leo hạng cực vui</div>
                </div>
                <div class="bg-white border-2 border-slate-200 rounded-2xl p-3.5 text-center shadow-sm">
                  <div class="text-2xl mb-1">🎯</div>
                  <div class="font-extrabold text-slate-900 text-sm">Sửa lỗi tức thì</div>
                  <div class="text-[11px] text-slate-500">Có căn cứ chi tiết</div>
                </div>
              </div>
            </div>

            <!-- Right Auth Card -->
            <div class="lg:col-span-6">
              ${
                isStudentTab
                  ? `
                <div class="card-game p-6 sm:p-8 anim-pop">
                  <div class="flex items-center justify-between mb-5">
                    <div>
                      <h2 class="text-2xl font-black text-slate-900">Học sinh vào lớp 🎒</h2>
                      <p class="text-sm text-slate-500 mt-0.5">Đăng nhập siêu nhanh — tự động lưu tiến độ của bạn!</p>
                    </div>
                    <div id="preview-avatar" class="w-14 h-14 rounded-2xl bg-teal-50 border-2 border-teal-200 flex items-center justify-center text-3xl">
                      ${state.selectedAvatar}
                    </div>
                  </div>

                  <form id="student-login-form" class="space-y-4">
                    <div>
                      <label class="block text-xs font-extrabold uppercase tracking-wider text-slate-600 mb-1.5">Họ và tên của bạn *</label>
                      <input id="stu-name" type="text" required autocomplete="name" placeholder="Ví dụ: Nguyễn Minh Anh"
                        class="w-full px-4 py-3 rounded-xl border-2 border-slate-200 focus:border-teal-500 focus:outline-none font-semibold text-slate-800 text-base" />
                    </div>

                    <div>
                      <label class="block text-xs font-extrabold uppercase tracking-wider text-slate-600 mb-1.5">Lớp *</label>
                      <input id="stu-class" type="text" required placeholder="Ví dụ: 7A, 8B, 9A..."
                        class="w-full px-4 py-3 rounded-xl border-2 border-slate-200 focus:border-teal-500 focus:outline-none font-semibold text-slate-800 text-base uppercase" />
                      ${
                        state.existingClasses.length
                          ? `<div class="flex flex-wrap gap-1.5 mt-2">
                              <span class="text-[11px] text-slate-400 self-center mr-1">Chọn nhanh:</span>
                              ${state.existingClasses
                                .slice(0, 8)
                                .map(
                                  (c) =>
                                    `<button type="button" class="quick-class-btn px-2.5 py-1 rounded-lg bg-slate-100 hover:bg-teal-100 text-slate-700 hover:text-teal-800 text-xs font-bold transition" data-cls="${esc(
                                      c
                                    )}">${esc(c)}</button>`
                                )
                                .join("")}
                            </div>`
                          : ""
                      }
                    </div>

                    <div>
                      <label class="block text-xs font-extrabold uppercase tracking-wider text-slate-600 mb-1.5">Chọn nhân vật đại diện</label>
                      <div class="grid grid-cols-5 sm:grid-cols-10 gap-1.5">
                        ${AVATARS.map(
                          (av) => `
                          <button type="button" class="avatar-pick w-10 h-10 rounded-xl border-2 flex items-center justify-center text-xl transition ${
                            av === state.selectedAvatar
                              ? "border-teal-500 bg-teal-50 scale-110 shadow-sm"
                              : "border-slate-200 bg-white hover:border-slate-400"
                          }" data-av="${av}">${av}</button>
                        `
                        ).join("")}
                      </div>
                    </div>

                    <div id="pin-row" class="hidden">
                      <label class="block text-xs font-extrabold uppercase tracking-wider text-slate-600 mb-1.5">Mã PIN 4 số (tùy chọn để bảo vệ nick)</label>
                      <input id="stu-pin" type="password" maxlength="6" placeholder="Để trống nếu không cần mã PIN"
                        class="w-full px-4 py-2.5 rounded-xl border-2 border-slate-200 focus:border-teal-500 focus:outline-none font-semibold" />
                    </div>
                    <div class="text-right">
                      <button type="button" id="toggle-pin-btn" class="text-xs font-bold text-slate-400 hover:text-teal-700">
                        + Đặt / Nhập mã PIN bảo vệ (không bắt buộc)
                      </button>
                    </div>

                    <button type="submit" id="stu-submit-btn"
                      class="w-full py-3.5 rounded-2xl bg-gradient-to-r from-teal-600 to-emerald-500 text-white font-black text-base btn-3d">
                      Vào Đấu Trường Ngay! 🚀
                    </button>
                  </form>
                </div>
                `
                  : `
                <div class="card-game p-6 sm:p-8 anim-pop border-indigo-200">
                  <div class="flex items-center gap-3 mb-5">
                    <div class="w-12 h-12 rounded-2xl bg-indigo-100 text-indigo-700 flex items-center justify-center text-2xl">👩‍🏫</div>
                    <div>
                      <h2 class="text-2xl font-black text-slate-900">Cổng Giáo Viên</h2>
                      <p class="text-sm text-slate-500">Theo dõi học sinh trực tiếp, phân tích lỗi sai & upload đề tự động</p>
                    </div>
                  </div>
                  <form id="teacher-login-form" class="space-y-4">
                    <div>
                      <label class="block text-xs font-extrabold uppercase tracking-wider text-slate-600 mb-1.5">Tên đăng nhập</label>
                      <input id="tch-user" type="text" required autocomplete="username" placeholder="Nhập tên đăng nhập giáo viên"
                        class="w-full px-4 py-3 rounded-xl border-2 border-slate-200 focus:border-indigo-500 focus:outline-none font-semibold" />
                    </div>
                    <div>
                      <label class="block text-xs font-extrabold uppercase tracking-wider text-slate-600 mb-1.5">Mật khẩu</label>
                      <input id="tch-pass" type="password" required autocomplete="current-password" placeholder="Nhập mật khẩu"
                        class="w-full px-4 py-3 rounded-xl border-2 border-slate-200 focus:border-indigo-500 focus:outline-none font-semibold" />
                    </div>
                    <button type="submit" id="tch-submit-btn"
                      class="w-full py-3.5 rounded-2xl bg-gradient-to-r from-indigo-600 to-violet-600 text-white font-black text-base btn-3d">
                      Đăng nhập Quản trị Giáo viên 🔐
                    </button>
                  </form>
                </div>
                `
              }
            </div>
          </div>
        </main>
      </div>
    `;

    document.getElementById("switch-login-role").onclick = () => {
      state.loginTab = isStudentTab ? "teacher" : "student";
      renderLogin();
    };

    if (isStudentTab) {
      document.querySelectorAll(".avatar-pick").forEach((btn) => {
        btn.onclick = () => {
          window.SoundFX.click();
          state.selectedAvatar = btn.dataset.av;
          document.getElementById("preview-avatar").textContent = state.selectedAvatar;
          document.querySelectorAll(".avatar-pick").forEach((b) => {
            const active = b.dataset.av === state.selectedAvatar;
            b.className = `avatar-pick w-10 h-10 rounded-xl border-2 flex items-center justify-center text-xl transition ${
              active ? "border-teal-500 bg-teal-50 scale-110 shadow-sm" : "border-slate-200 bg-white hover:border-slate-400"
            }`;
          });
        };
      });

      document.querySelectorAll(".quick-class-btn").forEach((btn) => {
        btn.onclick = () => {
          document.getElementById("stu-class").value = btn.dataset.cls;
        };
      });

      document.getElementById("toggle-pin-btn").onclick = () => {
        document.getElementById("pin-row").classList.toggle("hidden");
      };

      document.getElementById("student-login-form").onsubmit = async (e) => {
        e.preventDefault();
        const full_name = document.getElementById("stu-name").value.trim();
        const class_name = document.getElementById("stu-class").value.trim();
        const pin = document.getElementById("stu-pin").value.trim();
        const btn = document.getElementById("stu-submit-btn");
        btn.disabled = true;
        btn.textContent = "Đang vào đấu trường...";
        try {
          const res = await api("/api/auth/student/login", {
            method: "POST",
            body: JSON.stringify({ full_name, class_name, pin, avatar: state.selectedAvatar }),
          });
          window.SoundFX.victory();
          setSession(res.token, "student", res.student);
          toast(`Chào mừng ${res.student.full_name} (${res.student.class_name})! 🚀`, "success");
          window.StudentApp.mount();
        } catch (err) {
          if (err.data && err.data.pin_required) {
            document.getElementById("pin-row").classList.remove("hidden");
            document.getElementById("stu-pin").focus();
          }
          toast(err.message, "error");
          btn.disabled = false;
          btn.textContent = "Vào Đấu Trường Ngay! 🚀";
        }
      };
    } else {
      document.getElementById("teacher-login-form").onsubmit = async (e) => {
        e.preventDefault();
        const username = document.getElementById("tch-user").value.trim();
        const password = document.getElementById("tch-pass").value;
        const btn = document.getElementById("tch-submit-btn");
        btn.disabled = true;
        btn.textContent = "Đang xác thực...";
        try {
          const res = await api("/api/auth/teacher/login", {
            method: "POST",
            body: JSON.stringify({ username, password }),
          });
          setSession(res.token, "teacher", res.teacher);
          toast("Đăng nhập giáo viên thành công!", "success");
          window.TeacherApp.mount();
        } catch (err) {
          toast(err.message, "error");
          btn.disabled = false;
          btn.textContent = "Đăng nhập Quản trị Giáo viên 🔐";
        }
      };
    }
  }

  async function boot() {
    try {
      state.health = await api("/api/health");
    } catch (_) {}

    if (state.token) {
      try {
        const me = await api("/api/auth/me");
        if (me.authenticated && me.role === "student") {
          state.student = me.student;
          state.role = "student";
          startHeartbeat();
          window.StudentApp.mount();
          return;
        }
        if (me.authenticated && me.role === "teacher") {
          state.teacher = me.teacher;
          state.role = "teacher";
          window.TeacherApp.mount();
          return;
        }
      } catch (_) {
        localStorage.removeItem("lq_token");
        localStorage.removeItem("lq_role");
        state.token = "";
        state.role = "";
      }
    }
    renderLogin();
  }

  document.addEventListener("DOMContentLoaded", boot);

  return {
    state,
    esc,
    api,
    toast,
    launchConfetti,
    logout,
    setActivity,
    formatTimeAgo,
    renderLogin,
    AVATARS,
  };
})();
