/**
 * LexiQuest Student Game-Based Learning UI
 * - Adventure Map (All Lessons)
 * - Interactive Theory Briefing (Grammar Cards + Flip Key Phrases + Guided Example)
 * - 10-Stage Lesson Quest Map (A-J)
 * - All 7 Interactive Game Mechanics:
 *   1. mcq (Quiz Battle + keyboard shortcuts)
 *   2. word_form (Word Forge)
 *   3. verb_form (Verb Lab — single & dual-blank support)
 *   4. cloze (Interactive Story Builder with clickable blanks + word bank)
 *   5. error_fix (Bug Hunter — tap word tokens to pick error + type fix, or full sentence)
 *   6. reorder (Tactile Word Tile Builder)
 *   7. rewrite (Master Rewrite Boss with live keyword badge check)
 * - Boss Battle (15 mixed questions)
 * - Mistake Vault ("Kho lỗi sai" revenge quest)
 * - Leaderboard & Student Personal Skill Radar
 */
window.StudentApp = (function () {
  const GAME_META = {
    mcq: { icon: "⚡", label: "Quiz Battle", badgeBg: "bg-sky-100 text-sky-800" },
    word_form: { icon: "🧪", label: "Lò Biến Đổi Từ", badgeBg: "bg-violet-100 text-violet-800" },
    verb_form: { icon: "⚙️", label: "Phòng Chia Động Từ", badgeBg: "bg-indigo-100 text-indigo-800" },
    cloze: { icon: "📖", label: "Ghép Từ Đoạn Văn", badgeBg: "bg-emerald-100 text-emerald-800" },
    error_fix: { icon: "🔍", label: "Thám Tử Bắt Lỗi", badgeBg: "bg-rose-100 text-rose-800" },
    reorder: { icon: "🧩", label: "Ghép Thẻ Tạo Câu", badgeBg: "bg-amber-100 text-amber-800" },
    rewrite: { icon: "👑", label: "Vua Viết Lại Câu", badgeBg: "bg-orange-100 text-orange-800" },
    mixed: { icon: "⚔️", label: "Đấu Boss Tổng Hợp", badgeBg: "bg-fuchsia-100 text-fuchsia-800" },
  };

  let view = "home"; // 'home' | 'lesson' | 'theory' | 'play' | 'leaderboard' | 'profile'
  let activeLessonId = null;
  let profileData = null;

  // Game session state
  let game = null;
  let keydownHandler = null;
  let autoAdvanceTimer = null;
  let autoNextEnabled = localStorage.getItem("lq_autonext") === "1";

  function clearGameKeyListener() {
    if (keydownHandler) {
      window.removeEventListener("keydown", keydownHandler);
      keydownHandler = null;
    }
    if (autoAdvanceTimer) {
      clearTimeout(autoAdvanceTimer);
      autoAdvanceTimer = null;
    }
  }

  function renderNavbar() {
    const s = LQ.state.student;
    const muted = SoundFX.isMuted();
    return `
      <header class="sticky top-0 z-30 bg-white/95 backdrop-blur border-b-2 border-slate-200">
        <div class="max-w-6xl mx-auto px-4 py-2.5 flex items-center justify-between gap-3">
          <button id="nav-home" class="flex items-center gap-2.5 text-left group">
            <div class="w-10 h-10 rounded-2xl bg-gradient-to-br from-teal-600 to-emerald-500 text-white flex items-center justify-center text-xl shadow-sm group-hover:scale-105 transition">
              ⚡
            </div>
            <div class="hidden sm:block">
              <div class="font-black text-base text-slate-900 leading-none">LexiQuest</div>
              <div class="text-[11px] font-bold text-teal-700">Học Tiếng Anh Qua Game</div>
            </div>
          </button>

          <div class="flex items-center gap-2 sm:gap-3 flex-wrap justify-end">
            <button id="nav-mistakes" class="px-3 py-1.5 rounded-xl bg-rose-50 hover:bg-rose-100 border-2 border-rose-200 text-rose-700 text-xs font-extrabold flex items-center gap-1.5 transition">
              🎯 <span class="hidden md:inline">Kho lỗi sai</span>
              ${profileData && profileData.mistakes_count > 0 ? `<span class="px-1.5 py-0.5 rounded-full bg-rose-600 text-white text-[10px]">${profileData.mistakes_count}</span>` : ""}
            </button>

            <button id="nav-leaderboard" class="px-3 py-1.5 rounded-xl bg-amber-50 hover:bg-amber-100 border-2 border-amber-200 text-amber-800 text-xs font-extrabold flex items-center gap-1 transition">
              🏆 <span class="hidden md:inline">Xếp hạng</span>
            </button>

            <button id="nav-profile" class="px-3 py-1.5 rounded-xl bg-slate-100 hover:bg-slate-200 border-2 border-slate-200 text-slate-800 text-xs font-extrabold flex items-center gap-2 transition">
              <span class="text-base">${LQ.esc(s.avatar)}</span>
              <span class="max-w-[110px] truncate">${LQ.esc(s.full_name)}</span>
              <span class="px-1.5 py-0.5 rounded-md bg-teal-600 text-white text-[10px]">Lv.${s.level}</span>
              <span class="text-amber-600 font-black hidden sm:inline">${s.xp} XP</span>
            </button>

            <button id="nav-sound" title="Bật / Tắt âm thanh" class="w-9 h-9 rounded-xl border-2 border-slate-200 bg-white hover:bg-slate-100 flex items-center justify-center text-base">
              ${muted ? "🔇" : "🔊"}
            </button>

            <button id="nav-logout" title="Đổi tài khoản" class="px-2.5 py-1.5 rounded-xl border-2 border-slate-200 bg-white hover:bg-rose-50 hover:text-rose-700 hover:border-rose-200 text-xs font-bold text-slate-600 transition">
              Thoát
            </button>
          </div>
        </div>
      </header>
    `;
  }

  function bindNavbar() {
    const bind = (id, fn) => {
      const el = document.getElementById(id);
      if (el) el.onclick = fn;
    };
    bind("nav-home", () => {
      clearGameKeyListener();
      view = "home";
      LQ.setActivity("Đang ở Bản đồ phiêu lưu");
      loadAndRenderHome();
    });
    bind("nav-mistakes", () => startMistakesQuest());
    bind("nav-leaderboard", () => renderLeaderboard());
    bind("nav-profile", () => renderProfile());
    bind("nav-sound", () => {
      const m = SoundFX.toggleMute();
      document.getElementById("nav-sound").textContent = m ? "🔇" : "🔊";
      LQ.toast(m ? "Đã tắt âm thanh game" : "Đã bật âm thanh game 🔊", "info");
    });
    bind("nav-logout", () => {
      clearGameKeyListener();
      LQ.logout();
    });
  }

  async function mount() {
    view = "home";
    await loadAndRenderHome();
  }

  async function loadAndRenderHome() {
    clearGameKeyListener();
    try {
      const [lessonsRes, profRes] = await Promise.all([
        LQ.api("/api/lessons"),
        LQ.api("/api/student/profile"),
      ]);
      LQ.state.lessons = lessonsRes.lessons || [];
      profileData = profRes;
      if (profRes.student) {
        LQ.state.student = Object.assign({}, LQ.state.student, profRes.student);
      }
    } catch (err) {
      LQ.toast(err.message, "error");
    }
    renderHome();
  }

  // -------------------------------------------------------------------------
  // 1. ADVENTURE MAP HOME
  // -------------------------------------------------------------------------
  function renderHome() {
    const s = LQ.state.student;
    const lessons = LQ.state.lessons;
    const totalMastered = lessons.reduce((acc, l) => acc + (l.mastered_questions || 0), 0);
    const totalAllQ = lessons.reduce((acc, l) => acc + (l.total_questions || 0), 0);
    const weakestSkill = profileData && profileData.skills && profileData.skills.length
      ? profileData.skills[0]
      : null;

    document.getElementById("app").innerHTML = `
      ${renderNavbar()}
      <main class="max-w-6xl w-full mx-auto px-4 py-6 space-y-6 flex-1">
        <!-- Hero Banner -->
        <section class="rounded-3xl bg-gradient-to-r from-slate-900 via-teal-900 to-emerald-800 text-white p-6 sm:p-8 shadow-xl relative overflow-hidden">
          <div class="relative z-10 flex flex-col md:flex-row md:items-center justify-between gap-6">
            <div class="space-y-2">
              <div class="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-white/15 text-teal-200 text-xs font-extrabold">
                ${LQ.esc(s.avatar)} Lớp ${LQ.esc(s.class_name)} · Cấp độ ${s.level}
              </div>
              <h1 class="text-2xl sm:text-3xl font-black">Chào ${LQ.esc(s.full_name)}! Hôm nay chinh phục bài nào? 🚀</h1>
              <p class="text-teal-100/90 text-sm sm:text-base max-w-xl">
                Đọc <strong>Bí kíp Ngữ pháp</strong> trước để lấy +25 XP, sau đó vượt qua <strong>10 chặng mini-game (A–J)</strong> và thách đấu Boss tổng hợp!
              </p>
            </div>
            <div class="grid grid-cols-3 gap-3 shrink-0">
              <div class="bg-white/10 backdrop-blur rounded-2xl p-3.5 text-center border border-white/15">
                <div class="text-2xl font-black text-amber-300">${s.xp}</div>
                <div class="text-[11px] font-bold text-teal-100">Tổng XP</div>
              </div>
              <div class="bg-white/10 backdrop-blur rounded-2xl p-3.5 text-center border border-white/15">
                <div class="text-2xl font-black text-emerald-300">${profileData ? profileData.overall_accuracy : 0}%</div>
                <div class="text-[11px] font-bold text-teal-100">Chính xác</div>
              </div>
              <div class="bg-white/10 backdrop-blur rounded-2xl p-3.5 text-center border border-white/15">
                <div class="text-2xl font-black text-sky-300">${totalMastered}/${totalAllQ}</div>
                <div class="text-[11px] font-bold text-teal-100">Câu đã vượt</div>
              </div>
            </div>
          </div>
          ${
            weakestSkill && weakestSkill.accuracy < 75
              ? `<div class="mt-5 pt-4 border-t border-white/15 flex flex-wrap items-center justify-between gap-3">
                  <div class="text-xs sm:text-sm text-amber-200 font-semibold">
                    💡 Gợi ý thông minh: Kỹ năng cần luyện thêm của bạn là <strong class="text-white underline">${LQ.esc(weakestSkill.skill_tag)}</strong> (${weakestSkill.accuracy}%).
                  </div>
                  <button id="hero-mistakes-btn" class="px-4 py-2 rounded-xl bg-rose-500 hover:bg-rose-400 text-white text-xs font-black btn-3d">
                    🎯 Phục thù lỗi sai ngay
                  </button>
                </div>`
              : ""
          }
        </section>

        <!-- Worlds / Lessons Grid -->
        <section class="space-y-4">
          <div class="flex items-center justify-between">
            <h2 class="text-xl font-black text-slate-900">🗺️ Bản Đồ Bài Học (${lessons.length} Thế Giới)</h2>
            <span class="text-xs font-bold text-slate-500">Hoàn thành mỗi chặng ≥ 90% để nhận 3 ⭐</span>
          </div>

          <div class="grid grid-cols-1 md:grid-cols-2 gap-5">
            ${lessons
              .map((l) => {
                const pct = l.total_questions ? Math.round((l.mastered_questions / l.total_questions) * 100) : 0;
                const totalStars = (l.sections || []).reduce((a, sec) => a + (sec.stars || 0), 0);
                const maxStars = (l.sections || []).length * 3;
                return `
                  <div class="card-game card-game-hover overflow-hidden flex flex-col">
                    <div class="p-5 text-white relative" style="background: linear-gradient(135deg, ${LQ.esc(l.theme_color)}, ${LQ.esc(l.theme_color)}dd)">
                      <div class="flex items-center justify-between gap-2 mb-2">
                        <span class="px-3 py-1 rounded-full bg-white/20 text-xs font-black tracking-wide uppercase">${LQ.esc(l.lesson_code)}</span>
                        <span class="px-2.5 py-1 rounded-full bg-black/20 text-xs font-bold">${LQ.esc(l.level_tag)}</span>
                      </div>
                      <h3 class="text-xl font-black leading-snug">${LQ.esc(l.title_vi)}</h3>
                      <p class="text-white/85 text-sm font-semibold">${LQ.esc(l.title_en)}</p>

                      <div class="mt-4">
                        <div class="flex justify-between text-xs font-bold mb-1">
                          <span>Tiến độ chinh phục: ${l.mastered_questions}/${l.total_questions} câu</span>
                          <span>⭐ ${totalStars}/${maxStars}</span>
                        </div>
                        <div class="h-2.5 rounded-full bg-black/25 overflow-hidden">
                          <div class="h-full rounded-full bg-amber-300 transition-all duration-500" style="width:${pct}%"></div>
                        </div>
                      </div>
                    </div>

                    <div class="p-4 bg-white flex-1 flex flex-col justify-between gap-3">
                      <div class="flex flex-wrap gap-1.5">
                        ${(l.sections || [])
                          .map((sec) => {
                            const done = sec.stars > 0;
                            return `<span class="px-2 py-0.5 rounded-lg text-[11px] font-extrabold border ${
                              done ? "bg-emerald-50 border-emerald-300 text-emerald-800" : "bg-slate-50 border-slate-200 text-slate-500"
                            }" title="${LQ.esc(sec.title_vi)}">${LQ.esc(sec.section_code)}${done ? "★" : ""}</span>`;
                          })
                          .join("")}
                      </div>

                      <div class="grid grid-cols-3 gap-2 pt-1">
                        <button class="open-theory-btn px-3 py-2.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-800 font-extrabold text-xs btn-3d" data-id="${l.id}">
                          📖 Bí kíp ${l.theory_read ? "✓" : "+25XP"}
                        </button>
                        <button class="open-lesson-btn px-3 py-2.5 rounded-xl text-white font-extrabold text-xs btn-3d" style="background:${LQ.esc(l.theme_color)}" data-id="${l.id}">
                          🎮 10 Chặng
                        </button>
                        <button class="open-boss-btn px-3 py-2.5 rounded-xl bg-gradient-to-r from-rose-600 to-orange-500 text-white font-extrabold text-xs btn-3d" data-id="${l.id}">
                          ⚔️ Đấu Boss
                        </button>
                      </div>
                    </div>
                  </div>
                `;
              })
              .join("")}
          </div>
        </section>
      </main>
    `;

    bindNavbar();
    const hm = document.getElementById("hero-mistakes-btn");
    if (hm) hm.onclick = () => startMistakesQuest();

    document.querySelectorAll(".open-theory-btn").forEach((b) => {
      b.onclick = () => {
        SoundFX.click();
        openTheory(Number(b.dataset.id));
      };
    });
    document.querySelectorAll(".open-lesson-btn").forEach((b) => {
      b.onclick = () => {
        SoundFX.click();
        openLessonMap(Number(b.dataset.id));
      };
    });
    document.querySelectorAll(".open-boss-btn").forEach((b) => {
      b.onclick = () => {
        SoundFX.click();
        startBossFight(Number(b.dataset.id));
      };
    });
  }

  // -------------------------------------------------------------------------
  // 2. INTERACTIVE THEORY BRIEFING (Page 1 of PDF)
  // -------------------------------------------------------------------------
  function openTheory(lessonId) {
    activeLessonId = lessonId;
    const l = LQ.state.lessons.find((x) => x.id === lessonId);
    if (!l) return;
    view = "theory";
    LQ.setActivity(`Đang đọc Bí kíp ${l.lesson_code}: ${l.title_vi}`);

    const theory = l.theory || {};
    const cards = theory.grammar_cards || [];
    const phrases = theory.key_phrases || [];
    const guided = theory.guided_example || null;

    document.getElementById("app").innerHTML = `
      ${renderNavbar()}
      <main class="max-w-4xl w-full mx-auto px-4 py-6 space-y-6 flex-1 anim-pop">
        <div class="flex items-center justify-between gap-3">
          <button id="back-home" class="px-4 py-2 rounded-xl bg-white border-2 border-slate-200 font-bold text-sm hover:bg-slate-100">
            ← Bản đồ bài học
          </button>
          <span class="px-3.5 py-1.5 rounded-full text-white text-xs font-black" style="background:${LQ.esc(l.theme_color)}">
            ${LQ.esc(l.lesson_code)} · ${LQ.esc(l.level_tag)}
          </span>
        </div>

        <div class="rounded-3xl p-6 text-white shadow-lg" style="background: linear-gradient(135deg, ${LQ.esc(l.theme_color)}, ${LQ.esc(l.theme_color)}cc)">
          <div class="text-xs font-extrabold uppercase tracking-wider text-white/80">📖 Bí Kíp Ngữ Pháp & Từ Vựng Trọng Tâm</div>
          <h1 class="text-2xl sm:text-3xl font-black mt-1">${LQ.esc(l.title_vi)}</h1>
          <p class="text-white/90 font-semibold">${LQ.esc(l.title_en)}</p>
        </div>

        <!-- Grammar Cards -->
        ${
          cards.length
            ? `<div class="grid grid-cols-1 md:grid-cols-2 gap-4">
                ${cards
                  .map(
                    (c, idx) => `
                  <div class="card-game p-5 space-y-2.5">
                    <div class="flex items-center gap-2">
                      <span class="w-7 h-7 rounded-lg text-white font-black text-xs flex items-center justify-center shrink-0" style="background:${LQ.esc(l.theme_color)}">${idx + 1}</span>
                      <h3 class="font-extrabold text-slate-900 text-base">${LQ.esc(c.title)}</h3>
                    </div>
                    <p class="text-sm text-slate-600 leading-relaxed">${LQ.esc(c.body)}</p>
                    ${
                      c.example
                        ? `<div class="p-3 rounded-xl bg-slate-50 border-l-4 text-sm font-bold" style="border-color:${LQ.esc(l.theme_color)}; color:${LQ.esc(l.theme_color)}">
                            ✨ ${LQ.esc(c.example)}
                          </div>`
                        : ""
                    }
                  </div>
                `
                  )
                  .join("")}
              </div>`
            : `<div class="card-game p-6 text-center text-slate-500">Bài học này chưa có thẻ lý thuyết tóm tắt.</div>`
        }

        <!-- Interactive Key Phrases Flip Cards -->
        ${
          phrases.length
            ? `<div class="card-game p-5 space-y-3">
                <div class="flex items-center justify-between">
                  <h3 class="font-black text-slate-900 text-lg">🃏 Cụm từ trọng tâm (Bấm vào thẻ để lật nghĩa!)</h3>
                  <span class="text-xs font-bold text-slate-400">${phrases.length} cụm từ</span>
                </div>
                <div class="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  ${phrases
                    .map(
                      (p, i) => `
                    <button type="button" class="phrase-flip p-4 rounded-2xl border-2 border-slate-200 hover:border-teal-400 bg-slate-50 hover:bg-teal-50/50 text-left transition flex items-center justify-between" data-idx="${i}">
                      <div>
                        <div class="font-black text-slate-900 text-base">${LQ.esc(p.en)}</div>
                        <div class="phrase-vi text-sm font-bold text-teal-700 mt-1 hidden">👉 ${LQ.esc(p.vi)}</div>
                        <div class="phrase-hint text-xs text-slate-400 mt-1">Bấm để xem nghĩa tiếng Việt</div>
                      </div>
                      <span class="text-xl">🔄</span>
                    </button>
                  `
                    )
                    .join("")}
                </div>
              </div>`
            : ""
        }

        <!-- Guided Example -->
        ${
          guided && guided.prompt
            ? `<div class="card-game p-5 bg-amber-50/70 border-amber-200 space-y-2">
                <div class="text-xs font-black uppercase text-amber-700">💡 Ví dụ có hướng dẫn</div>
                <div class="font-bold text-slate-800">${LQ.esc(guided.prompt)}</div>
                <div class="font-black text-lg" style="color:${LQ.esc(l.theme_color)}">➔ ${LQ.esc(guided.answer)}</div>
                ${guided.note ? `<p class="text-sm text-slate-600">${LQ.esc(guided.note)}</p>` : ""}
              </div>`
            : ""
        }

        ${theory.references ? `<p class="text-xs text-slate-400 text-center">Tài liệu tham khảo: ${LQ.esc(theory.references)}</p>` : ""}

        <div class="flex flex-wrap items-center justify-center gap-3 pt-2">
          <button id="claim-theory-btn" class="px-7 py-3.5 rounded-2xl text-white font-black text-base btn-3d" style="background:${LQ.esc(l.theme_color)}">
            ${l.theory_read ? "Vào Bản Đồ 10 Chặng →" : "Đã hiểu Bí kíp! Nhận +25 XP & Vào Chơi 🚀"}
          </button>
        </div>
      </main>
    `;

    bindNavbar();
    document.getElementById("back-home").onclick = () => loadAndRenderHome();
    document.querySelectorAll(".phrase-flip").forEach((btn) => {
      btn.onclick = () => {
        SoundFX.click();
        btn.querySelector(".phrase-vi").classList.toggle("hidden");
        btn.querySelector(".phrase-hint").classList.toggle("hidden");
      };
    });
    document.getElementById("claim-theory-btn").onclick = async () => {
      try {
        const r = await LQ.api(`/api/lessons/${l.id}/theory-read`, { method: "POST" });
        if (r.xp_awarded > 0) {
          SoundFX.victory();
          LQ.state.student.xp = r.xp;
          LQ.state.student.level = r.level;
          l.theory_read = true;
          LQ.toast(`Tuyệt vời! Bạn nhận được +${r.xp_awarded} XP từ Bí kíp Ngữ pháp! 🌟`, "success");
        }
      } catch (_) {}
      openLessonMap(l.id);
    };
  }

  // -------------------------------------------------------------------------
  // 3. LESSON 10-QUEST MAP (Sections A–J)
  // -------------------------------------------------------------------------
  function openLessonMap(lessonId) {
    activeLessonId = lessonId;
    const l = LQ.state.lessons.find((x) => x.id === lessonId);
    if (!l) {
      loadAndRenderHome();
      return;
    }
    view = "lesson";
    LQ.setActivity(`Đang chọn chặng trong ${l.lesson_code}: ${l.title_vi}`);

    document.getElementById("app").innerHTML = `
      ${renderNavbar()}
      <main class="max-w-5xl w-full mx-auto px-4 py-6 space-y-6 flex-1 anim-pop">
        <div class="flex flex-wrap items-center justify-between gap-3">
          <button id="back-home" class="px-4 py-2 rounded-xl bg-white border-2 border-slate-200 font-bold text-sm hover:bg-slate-100">
            ← Tất cả bài học
          </button>
          <div class="flex gap-2">
            <button id="goto-theory" class="px-4 py-2 rounded-xl bg-white border-2 border-slate-200 font-extrabold text-xs hover:bg-slate-100">
              📖 Xem lại Bí kíp
            </button>
            <button id="goto-boss" class="px-4 py-2 rounded-xl bg-gradient-to-r from-rose-600 to-orange-500 text-white font-extrabold text-xs btn-3d">
              ⚔️ Đấu Boss Tổng Hợp
            </button>
          </div>
        </div>

        <div class="rounded-3xl p-6 text-white shadow-lg flex flex-col sm:flex-row sm:items-center justify-between gap-4"
          style="background: linear-gradient(135deg, ${LQ.esc(l.theme_color)}, ${LQ.esc(l.theme_color)}cc)">
          <div>
            <div class="text-xs font-black uppercase tracking-wider text-white/80">${LQ.esc(l.lesson_code)} · ${LQ.esc(l.level_tag)}</div>
            <h1 class="text-2xl sm:text-3xl font-black mt-0.5">${LQ.esc(l.title_vi)}</h1>
            <p class="text-white/90 font-semibold text-sm">${LQ.esc(l.title_en)}</p>
          </div>
          <div class="bg-black/20 rounded-2xl px-4 py-3 text-center">
            <div class="text-2xl font-black">${l.mastered_questions}/${l.total_questions}</div>
            <div class="text-[11px] font-bold text-white/80">Câu đã chinh phục</div>
          </div>
        </div>

        <div class="grid grid-cols-1 sm:grid-cols-2 gap-4">
          ${(l.sections || [])
            .map((sec) => {
              const gm = GAME_META[sec.game_type] || GAME_META.mcq;
              const starHtml = [1, 2, 3]
                .map((n) => `<span class="${n <= sec.stars ? "text-amber-400" : "text-slate-200"} text-lg">★</span>`)
                .join("");
              return `
                <div class="card-game card-game-hover p-5 flex flex-col justify-between gap-3">
                  <div class="flex items-start justify-between gap-3">
                    <div class="flex items-center gap-3">
                      <div class="w-12 h-12 rounded-2xl text-white font-black text-xl flex items-center justify-center shrink-0 shadow-sm" style="background:${LQ.esc(l.theme_color)}">
                        ${LQ.esc(sec.section_code)}
                      </div>
                      <div>
                        <div class="flex items-center gap-2 flex-wrap">
                          <span class="px-2 py-0.5 rounded-md text-[11px] font-extrabold ${gm.badgeBg}">${gm.icon} ${gm.label}</span>
                          <span class="text-xs font-bold text-slate-400">${sec.question_count} câu</span>
                        </div>
                        <h3 class="font-black text-slate-900 text-base mt-1">${LQ.esc(sec.title_vi)}</h3>
                      </div>
                    </div>
                    <div class="text-right shrink-0">
                      <div>${starHtml}</div>
                      ${sec.plays > 0 ? `<div class="text-[11px] font-bold text-emerald-700">Cao nhất: ${sec.best_pct}%</div>` : `<div class="text-[11px] font-bold text-slate-400">Chưa chơi</div>`}
                    </div>
                  </div>
                  <p class="text-xs text-slate-500">${LQ.esc(sec.instruction_vi)}</p>
                  <button class="play-sec-btn w-full py-2.5 rounded-xl text-white font-extrabold text-sm btn-3d" style="background:${LQ.esc(l.theme_color)}" data-sec-id="${sec.id}">
                    ${sec.plays > 0 ? "Chơi lại để phá kỷ lục 🔥" : "Bắt đầu Chặng " + LQ.esc(sec.section_code) + " →"}
                  </button>
                </div>
              `;
            })
            .join("")}
        </div>
      </main>
    `;

    bindNavbar();
    document.getElementById("back-home").onclick = () => loadAndRenderHome();
    document.getElementById("goto-theory").onclick = () => openTheory(l.id);
    document.getElementById("goto-boss").onclick = () => startBossFight(l.id);
    document.querySelectorAll(".play-sec-btn").forEach((b) => {
      b.onclick = () => {
        SoundFX.click();
        startSectionQuest(Number(b.dataset.secId));
      };
    });
  }

  // -------------------------------------------------------------------------
  // 4. GAME LAUNCHERS (Section Quest / Boss Fight / Mistake Vault)
  // -------------------------------------------------------------------------
  async function startSectionQuest(sectionId) {
    try {
      const data = await LQ.api(`/api/sections/${sectionId}/play`);
      initGameSession(data);
    } catch (err) {
      LQ.toast(err.message, "error");
    }
  }

  async function startBossFight(lessonId) {
    try {
      const data = await LQ.api(`/api/lessons/${lessonId}/boss`);
      if (!data.questions || !data.questions.length) {
        LQ.toast("Bài học này chưa có đủ câu hỏi để đấu Boss.", "warning");
        return;
      }
      initGameSession(data);
    } catch (err) {
      LQ.toast(err.message, "error");
    }
  }

  async function startMistakesQuest() {
    try {
      const data = await LQ.api("/api/student/mistakes-quest");
      if (!data.questions || !data.questions.length) {
        LQ.toast("Tuyệt vời! Bạn chưa có câu sai nào trong Kho lỗi sai 🎉", "success");
        return;
      }
      initGameSession(data);
    } catch (err) {
      LQ.toast(err.message, "error");
    }
  }

  function initGameSession(payload) {
    clearGameKeyListener();
    view = "play";
    game = {
      mode: payload.mode,
      lesson_id: payload.lesson_id,
      lesson_code: payload.lesson_code,
      lesson_title_vi: payload.lesson_title_vi,
      theme_color: payload.theme_color || "#0f766e",
      section: payload.section,
      questions: payload.questions || [],
      idx: 0,
      score: 0,
      xp: 0,
      combo: 0,
      maxCombo: 0,
      logIds: [],
      startedAt: Date.now(),
      qStartedAt: Date.now(),
      locked: false,
      lockedAt: 0,
      feedback: null,
      // Special per-mode state
      reorderPicked: [],
      errSelectedIndices: [],
      errFullMode: false,
      // Cloze passage state
      clozeAnswers: {},
      clozeActiveNum: null,
      clozeResults: null,
    };

    if (game.section && game.section.game_type === "cloze") {
      game.clozeActiveNum = game.questions[0] ? game.questions[0].q_number : null;
      renderClozeArena();
    } else {
      renderQuestionArena();
    }
  }

  // -------------------------------------------------------------------------
  // 5A. INTERACTIVE CLOZE PASSAGE ARENA (Section G — Story Builder)
  // -------------------------------------------------------------------------
  function renderClozeArena() {
    const sec = game.section;
    const qs = game.questions;
    const wordBank = sec.word_bank || [];
    const usedWords = new Set(Object.values(game.clozeAnswers).filter(Boolean));
    const filledCount = qs.filter((q) => game.clozeAnswers[q.q_number]).length;
    const isGraded = !!game.clozeResults;

    // Render passage HTML with clickable blanks
    let passageHtml = LQ.esc(sec.passage_text || "").replace(/\n\n/g, "</p><p class='mt-4'>");
    qs.forEach((q) => {
      const n = q.q_number;
      const val = game.clozeAnswers[n] || "";
      const isActive = !isGraded && game.clozeActiveNum === n;
      let cls = "cloze-blank";
      if (isGraded) {
        const r = game.clozeResults[n];
        cls += r && r.is_correct ? " correct" : " wrong";
      } else if (isActive) {
        cls += " active";
      } else if (val) {
        cls += " filled";
      }
      const label = val ? `(${n}) ${LQ.esc(val)}` : `(${n}) ______`;
      const pill = `<button type="button" class="${cls}" data-blank="${n}">${label}</button>`;
      const reBlank = new RegExp(`\\(${n}\\)\\s*_{2,}`, "g");
      passageHtml = passageHtml.replace(reBlank, pill);
    });

    document.getElementById("app").innerHTML = `
      <div class="min-h-screen flex flex-col">
        <header class="sticky top-0 z-30 bg-white border-b-2 border-slate-200 px-4 py-3">
          <div class="max-w-5xl mx-auto flex items-center justify-between gap-3">
            <button id="quit-game" class="px-3 py-1.5 rounded-xl bg-slate-100 hover:bg-slate-200 font-bold text-xs text-slate-700">✕ Thoát</button>
            <div class="text-center">
              <div class="text-xs font-black uppercase" style="color:${LQ.esc(game.theme_color)}">${LQ.esc(game.lesson_code)} · Phần ${LQ.esc(sec.section_code)}</div>
              <div class="font-black text-slate-900 text-sm sm:text-base">📖 ${LQ.esc(sec.passage_title || sec.title_vi)}</div>
            </div>
            <div class="px-3 py-1.5 rounded-xl bg-emerald-100 text-emerald-800 font-black text-xs">
              Đã điền: ${filledCount}/${qs.length}
            </div>
          </div>
        </header>

        <main class="max-w-5xl w-full mx-auto px-4 py-6 grid grid-cols-1 lg:grid-cols-12 gap-6 flex-1">
          <!-- Passage Column -->
          <div class="lg:col-span-8 card-game p-6 sm:p-7 space-y-4">
            <div class="flex items-center justify-between border-b border-slate-100 pb-3">
              <h2 class="text-xl font-black text-slate-900">${LQ.esc(sec.passage_title || "Đoạn văn điền từ")}</h2>
              <span class="text-xs font-bold text-slate-400">Chọn chỗ trống → Bấm từ trong khung</span>
            </div>
            <div class="text-base sm:text-lg leading-loose text-slate-800 font-medium">
              <p>${passageHtml}</p>
            </div>

            ${
              isGraded
                ? `<div class="mt-6 pt-5 border-t-2 border-slate-100 space-y-2.5">
                    <h3 class="font-black text-slate-900 text-base">📋 Chi tiết đáp án & căn cứ:</h3>
                    <div class="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                      ${qs
                        .map((q) => {
                          const r = game.clozeResults[q.q_number] || {};
                          return `
                            <div class="p-3 rounded-xl border-2 text-xs ${r.is_correct ? "bg-emerald-50 border-emerald-200" : "bg-rose-50 border-rose-200"}">
                              <div class="flex items-center justify-between font-black">
                                <span>Câu (${q.q_number}): ${r.is_correct ? "✅ Đúng" : "❌ Sai"}</span>
                                <span class="text-emerald-800">${LQ.esc(r.correct_answer || "")}</span>
                              </div>
                              ${!r.is_correct ? `<div class="text-rose-700 mt-0.5">Bạn chọn: <strong>${LQ.esc(game.clozeAnswers[q.q_number] || "(trống)")}</strong></div>` : ""}
                              ${r.explanation ? `<div class="text-slate-600 mt-1">💡 ${LQ.esc(r.explanation)}</div>` : ""}
                            </div>
                          `;
                        })
                        .join("")}
                    </div>
                  </div>`
                : ""
            }
          </div>

          <!-- Word Bank Column -->
          <div class="lg:col-span-4 space-y-4">
            <div class="card-game p-5 sticky top-20 space-y-4">
              <div>
                <h3 class="font-black text-slate-900 text-base">🧰 Kho Từ Vựng (${wordBank.length} từ)</h3>
                <p class="text-xs text-slate-500 mt-0.5">Mỗi từ chỉ dùng 1 lần. Có 2 từ thừa gây nhiễu!</p>
              </div>
              <div class="flex flex-wrap gap-2">
                ${wordBank
                  .map((w) => {
                    const isUsed = usedWords.has(w);
                    return `<button type="button" class="word-chip ${isUsed ? "used" : ""}" data-word="${LQ.esc(w)}" ${isGraded ? "disabled" : ""}>${LQ.esc(w)}</button>`;
                  })
                  .join("")}
              </div>

              ${
                !isGraded
                  ? `
                    <div class="pt-3 border-t border-slate-100 space-y-2">
                      <button id="submit-cloze-btn" class="w-full py-3.5 rounded-2xl bg-gradient-to-r from-emerald-600 to-teal-500 text-white font-black text-sm btn-3d">
                        Chấm điểm đoạn văn 🚀 (${filledCount}/${qs.length})
                      </button>
                      <button id="clear-cloze-btn" class="w-full py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-600 font-bold text-xs">
                        🔄 Xóa hết để chọn lại
                      </button>
                    </div>
                  `
                  : `
                    <div class="pt-3 border-t border-slate-100">
                      <button id="finish-cloze-btn" class="w-full py-3.5 rounded-2xl bg-gradient-to-r from-indigo-600 to-violet-600 text-white font-black text-sm btn-3d">
                        Xem tổng kết & Nhận XP 🏆
                      </button>
                    </div>
                  `
              }
            </div>
          </div>
        </main>
      </div>
    `;

    document.getElementById("quit-game").onclick = () => openLessonMap(game.lesson_id);

    if (!isGraded) {
      document.querySelectorAll(".cloze-blank").forEach((btn) => {
        btn.onclick = () => {
          SoundFX.click();
          const n = Number(btn.dataset.blank);
          if (game.clozeActiveNum === n && game.clozeAnswers[n]) {
            // Clicking an already-active filled blank clears it
            delete game.clozeAnswers[n];
          } else {
            game.clozeActiveNum = n;
          }
          renderClozeArena();
        };
      });

      document.querySelectorAll(".word-chip").forEach((btn) => {
        btn.onclick = () => {
          SoundFX.click();
          const w = btn.dataset.word;
          let target = game.clozeActiveNum;
          if (!target) {
            const firstEmpty = qs.find((q) => !game.clozeAnswers[q.q_number]);
            target = firstEmpty ? firstEmpty.q_number : qs[0].q_number;
          }
          game.clozeAnswers[target] = w;
          // Auto advance to next empty blank
          const nextEmpty = qs.find((q) => q.q_number > target && !game.clozeAnswers[q.q_number]) || qs.find((q) => !game.clozeAnswers[q.q_number]);
          game.clozeActiveNum = nextEmpty ? nextEmpty.q_number : null;
          renderClozeArena();
        };
      });

      document.getElementById("clear-cloze-btn").onclick = () => {
        game.clozeAnswers = {};
        game.clozeActiveNum = qs[0] ? qs[0].q_number : null;
        renderClozeArena();
      };

      document.getElementById("submit-cloze-btn").onclick = async () => {
        const btn = document.getElementById("submit-cloze-btn");
        btn.disabled = true;
        btn.textContent = "Đang chấm bài...";
        const results = {};
        let score = 0;
        let xp = 0;
        let combo = 0;
        let maxCombo = 0;
        for (const q of qs) {
          const ans = game.clozeAnswers[q.q_number] || "";
          const res = await LQ.api("/api/play/check", {
            method: "POST",
            body: JSON.stringify({
              question_id: q.id,
              answer: ans,
              combo,
              activity_label: `Đang làm ${game.lesson_code} • Phần G (Câu ${q.q_number})`,
            }),
          });
          results[q.q_number] = res;
          if (res.log_id) game.logIds.push(res.log_id);
          if (res.is_correct) {
            score++;
            combo++;
            maxCombo = Math.max(maxCombo, combo);
            xp += res.xp_delta;
          } else {
            combo = 0;
          }
        }
        game.score = score;
        game.xp = xp;
        game.maxCombo = maxCombo;
        game.clozeResults = results;
        if (score >= qs.length * 0.7) SoundFX.victory();
        else SoundFX.click();
        renderClozeArena();
      };
    } else {
      document.getElementById("finish-cloze-btn").onclick = () => finishGameSession();
      keydownHandler = (e) => {
        if (e.key === "Enter" || e.key === " " || e.key === "ArrowRight") {
          e.preventDefault();
          finishGameSession();
        }
      };
      window.addEventListener("keydown", keydownHandler);
    }
  }

  // -------------------------------------------------------------------------
  // 5B. STANDARD & SPECIALIZED QUESTION ARENA (MCQ, Word Form, Verb Form, Error Fix, Reorder, Rewrite)
  // -------------------------------------------------------------------------
  function renderQuestionArena() {
    clearGameKeyListener();
    const q = game.questions[game.idx];
    if (!q) {
      finishGameSession();
      return;
    }

    const total = game.questions.length;
    const pct = Math.round(((game.idx + (game.locked ? 1 : 0)) / total) * 100);
    const gm = GAME_META[q.game_type] || GAME_META.mcq;
    const isCorrect = !!(game.locked && game.feedback && game.feedback.is_correct);
    const isWrong = !!(game.locked && game.feedback && !game.feedback.is_correct);
    const inpStateCls = isCorrect ? "input-correct" : isWrong ? "input-wrong" : "";
    const filledCorrectWord = isCorrect && game.feedback ? (game.feedback.raw_correct_answer || "") : "";

    LQ.setActivity(`Đang làm ${game.lesson_code} • ${q.skill_tag} (Câu ${game.idx + 1}/${total})`);

    let bodyHtml = "";

    // --- 1. MCQ ---
    if (q.game_type === "mcq") {
      const opts = (q.extra_data && q.extra_data.options) || {};
      const keys = ["A", "B", "C", "D"].filter((k) => opts[k] !== undefined);
      const rightKey = game.locked && game.feedback ? (game.feedback.raw_correct_answer || "").toUpperCase() : "";
      const inlineFill = isCorrect && opts[rightKey] ? opts[rightKey] : "";
      bodyHtml = `
        <div class="text-xl sm:text-2xl font-extrabold text-slate-900 leading-relaxed mb-6">
          <span class="text-slate-400 mr-1.5">#${q.q_number}.</span> ${highlightBlanks(q.prompt, inlineFill)}
        </div>
        <div class="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
          ${keys
            .map((k) => {
              let cls = "option-tile p-4 flex items-center justify-between gap-3 text-left";
              let statusIcon = "";
              if (game.locked && game.feedback) {
                cls += " locked";
                if (k === rightKey) {
                  cls += " correct";
                  statusIcon = `<span class="font-black text-xl shrink-0">✓</span>`;
                } else if (k === game.lastPicked) {
                  cls += " wrong";
                  statusIcon = `<span class="font-black text-xl shrink-0">✕</span>`;
                }
              }
              return `
                <button type="button" class="${cls}" data-opt="${k}" ${game.locked ? "disabled" : ""}>
                  <div class="flex items-center gap-3.5 min-w-0">
                    <span class="opt-key-badge w-9 h-9 rounded-xl bg-slate-100 border border-slate-200 font-black text-slate-700 flex items-center justify-center shrink-0">${k}</span>
                    <span class="font-bold text-base text-slate-800">${LQ.esc(opts[k])}</span>
                  </div>
                  ${statusIcon}
                </button>
              `;
            })
            .join("")}
        </div>
        ${!game.locked ? `<p class="text-[11px] text-slate-400 mt-4 text-center">⌨️ Phím tắt: <strong>A–D</strong> hoặc <strong>1–4</strong> để chọn đáp án · Sau khi trả lời bấm <strong>Enter / Space / →</strong> để qua câu</p>` : ""}
      `;
    }

    // --- 2. WORD FORM ---
    else if (q.game_type === "word_form") {
      const root = (q.extra_data && q.extra_data.root_word) || "";
      const hint = (q.extra_data && q.extra_data.hint) || "";
      bodyHtml = `
        <div class="flex flex-wrap items-center gap-2 mb-4">
          ${root ? `<span class="px-3.5 py-1.5 rounded-xl bg-violet-100 border-2 border-violet-300 text-violet-900 font-black text-sm">🧪 Từ gốc: ${LQ.esc(root)}</span>` : ""}
          ${hint ? `<span class="px-3 py-1.5 rounded-xl bg-amber-100 text-amber-900 font-bold text-xs">💡 Nghĩa: ${LQ.esc(hint)}</span>` : ""}
        </div>
        <div class="text-xl sm:text-2xl font-extrabold text-slate-900 leading-relaxed mb-6">
          <span class="text-slate-400 mr-1.5">#${q.q_number}.</span> ${highlightBlanks(q.prompt, filledCorrectWord)}
        </div>
        <form id="text-ans-form" class="flex flex-col sm:flex-row gap-3">
          <div class="relative flex-1">
            <input id="ans-input-1" type="text" autocomplete="off" spellcheck="false" placeholder="Nhập từ đã biến đổi rồi bấm Enter..."
              value="${LQ.esc(game.lastTyped || "")}" ${game.locked ? "readonly" : ""}
              class="w-full px-4 py-3.5 pr-11 rounded-2xl border-2 border-slate-300 focus:border-violet-500 focus:outline-none text-lg font-extrabold text-slate-900 transition ${inpStateCls}" />
            ${isCorrect ? `<span class="absolute right-3.5 top-1/2 -translate-y-1/2 text-emerald-600 font-black text-2xl">✓</span>` : ""}
            ${isWrong ? `<span class="absolute right-3.5 top-1/2 -translate-y-1/2 text-rose-600 font-black text-2xl">✕</span>` : ""}
          </div>
          ${
            !game.locked
              ? `<button type="submit" class="px-7 py-3.5 rounded-2xl bg-violet-600 text-white font-black text-base btn-3d">Kiểm tra ↵</button>`
              : ""
          }
        </form>
      `;
    }

    // --- 3. VERB FORM (Supports 1 or 2 blanks!) ---
    else if (q.game_type === "verb_form") {
      const cue = (q.extra_data && q.extra_data.cue) || "";
      const blanks = (q.extra_data && q.extra_data.blanks) || 1;
      bodyHtml = `
        <div class="flex flex-wrap items-center gap-2 mb-4">
          ${cue ? `<span class="px-3.5 py-1.5 rounded-xl bg-indigo-100 border-2 border-indigo-300 text-indigo-900 font-black text-sm">⚙️ Động từ gợi ý: (${LQ.esc(cue)})</span>` : ""}
        </div>
        <div class="text-xl sm:text-2xl font-extrabold text-slate-900 leading-relaxed mb-6">
          <span class="text-slate-400 mr-1.5">#${q.q_number}.</span> ${highlightBlanks(q.prompt, blanks === 1 ? filledCorrectWord : "")}
        </div>
        <form id="text-ans-form" class="space-y-3">
          ${
            blanks >= 2
              ? `<div class="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label class="text-xs font-extrabold text-slate-500 mb-1 block">Chỗ trống 1</label>
                    <input id="ans-input-1" type="text" autocomplete="off" spellcheck="false" placeholder="Ví dụ: had / did"
                      value="${LQ.esc((game.lastTypedParts && game.lastTypedParts[0]) || "")}" ${game.locked ? "readonly" : ""}
                      class="w-full px-4 py-3 rounded-2xl border-2 border-slate-300 focus:border-indigo-500 focus:outline-none text-lg font-extrabold transition ${inpStateCls}" />
                  </div>
                  <div>
                    <label class="text-xs font-extrabold text-slate-500 mb-1 block">Chỗ trống 2</label>
                    <input id="ans-input-2" type="text" autocomplete="off" spellcheck="false" placeholder="Ví dụ: started / realise"
                      value="${LQ.esc((game.lastTypedParts && game.lastTypedParts[1]) || "")}" ${game.locked ? "readonly" : ""}
                      class="w-full px-4 py-3 rounded-2xl border-2 border-slate-300 focus:border-indigo-500 focus:outline-none text-lg font-extrabold transition ${inpStateCls}" />
                  </div>
                </div>`
              : `<div class="relative">
                  <input id="ans-input-1" type="text" autocomplete="off" spellcheck="false" placeholder="Nhập dạng đúng của động từ rồi bấm Enter..."
                    value="${LQ.esc(game.lastTyped || "")}" ${game.locked ? "readonly" : ""}
                    class="w-full px-4 py-3.5 pr-11 rounded-2xl border-2 border-slate-300 focus:border-indigo-500 focus:outline-none text-lg font-extrabold transition ${inpStateCls}" />
                  ${isCorrect ? `<span class="absolute right-3.5 top-1/2 -translate-y-1/2 text-emerald-600 font-black text-2xl">✓</span>` : ""}
                  ${isWrong ? `<span class="absolute right-3.5 top-1/2 -translate-y-1/2 text-rose-600 font-black text-2xl">✕</span>` : ""}
                </div>`
          }
          ${
            !game.locked
              ? `<button type="submit" class="w-full sm:w-auto px-8 py-3.5 rounded-2xl bg-indigo-600 text-white font-black text-base btn-3d">Kiểm tra ↵</button>`
              : ""
          }
        </form>
      `;
    }

    // --- 4. ERROR FIX (Bug Hunter Detective!) ---
    else if (q.game_type === "error_fix") {
      const tokens = q.prompt.split(/\s+/);
      const pickedPhrase = game.errSelectedIndices
        .slice()
        .sort((a, b) => a - b)
        .map((i) => tokens[i].replace(/[.,!?;:]+$/, ""))
        .join(" ");

      bodyHtml = `
        <div class="mb-3 flex items-center justify-between flex-wrap gap-2">
          <span class="text-xs font-extrabold text-rose-700 bg-rose-50 px-3 py-1 rounded-lg border border-rose-200">
            🔍 Bấm từ sai → gõ phần sửa → bấm Enter
          </span>
          ${
            !game.locked
              ? `<button type="button" id="toggle-err-mode" class="text-xs font-bold text-slate-500 hover:text-indigo-700 underline">
                  ${game.errFullMode ? "Chuyển sang chế độ bấm chọn lỗi" : "Hoặc tự nhập cả câu đã sửa"}
                </button>`
              : ""
          }
        </div>

        <div class="p-5 rounded-2xl border-2 mb-5 leading-loose transition ${isCorrect ? "bg-emerald-50 border-emerald-400" : "bg-slate-50 border-slate-200"}">
          <span class="text-slate-400 font-black mr-2">#${q.q_number}.</span>
          ${tokens
            .map((tok, i) => {
              const picked = game.errSelectedIndices.includes(i);
              return `<button type="button" class="err-token ${picked ? (isCorrect ? "!bg-emerald-500 !text-white !border-emerald-600 !no-underline" : "picked") : ""}" data-tidx="${i}" ${game.locked ? "disabled" : ""}>${LQ.esc(tok)}</button>`;
            })
            .join(" ")}
        </div>

        <form id="text-ans-form" class="space-y-3">
          ${
            game.errFullMode
              ? `<div>
                  <label class="text-xs font-extrabold text-slate-600 mb-1 block">Viết lại cả câu đã sửa đúng:</label>
                  <input id="ans-input-1" type="text" autocomplete="off" placeholder="Nhập cả câu đã sửa rồi bấm Enter..."
                    value="${LQ.esc(game.lastTyped || "")}" ${game.locked ? "readonly" : ""}
                    class="w-full px-4 py-3.5 rounded-2xl border-2 border-slate-300 focus:border-rose-500 focus:outline-none text-base font-bold transition ${inpStateCls}" />
                </div>`
              : `<div class="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div class="p-3.5 rounded-2xl border-2 transition ${isCorrect ? "bg-emerald-50 border-emerald-400" : "bg-rose-50 border-rose-200"}">
                    <div class="text-[11px] font-extrabold uppercase ${isCorrect ? "text-emerald-700" : "text-rose-600"}">Phần bạn chọn là sai:</div>
                    <div class="font-black text-lg mt-0.5 ${isCorrect ? "text-emerald-900" : "text-rose-900"}">${pickedPhrase ? LQ.esc(pickedPhrase) : "<span class='text-rose-300 font-semibold text-sm'>Chưa bấm chọn từ nào...</span>"}</div>
                  </div>
                  <div>
                    <label class="text-xs font-extrabold text-emerald-700 mb-1 block">Sửa thành:</label>
                    <input id="ans-input-1" type="text" autocomplete="off" spellcheck="false" placeholder="Gõ từ sửa đúng rồi bấm Enter..."
                      value="${LQ.esc(game.lastTyped || "")}" ${game.locked ? "readonly" : ""}
                      class="w-full px-4 py-3 rounded-2xl border-2 border-emerald-300 focus:border-emerald-600 focus:outline-none text-lg font-extrabold transition ${inpStateCls}" />
                  </div>
                </div>`
          }
          ${
            !game.locked
              ? `<button type="submit" class="px-8 py-3.5 rounded-2xl bg-rose-600 text-white font-black text-base btn-3d">Bắt lỗi & Sửa ngay ↵</button>`
              : ""
          }
        </form>
      `;
    }

    // --- 5. REORDER (Tactile Word Tile Builder!) ---
    else if (q.game_type === "reorder") {
      const chunks = (q.extra_data && q.extra_data.chunks) || [];
      const builtSentence = buildReorderString(game.reorderPicked.map((i) => chunks[i]));
      bodyHtml = `
        <div class="text-xs font-extrabold text-amber-700 mb-3">🧩 Bấm các thẻ từ để ghép câu (#${q.q_number}) · ⌨️ <strong>Backspace</strong> để hoàn tác, <strong>Enter</strong> để chấm</div>

        <!-- Answer Drop Zone -->
        <div class="min-h-[82px] p-4 rounded-2xl border-2 flex flex-wrap items-center gap-2 mb-5 transition ${
          isCorrect
            ? "bg-emerald-50 border-emerald-500 ring-4 ring-emerald-200/60"
            : isWrong
            ? "bg-rose-50 border-rose-400"
            : "bg-amber-50/70 border-dashed border-amber-300"
        }">
          ${
            game.reorderPicked.length
              ? game.reorderPicked
                  .map(
                    (cIdx, pos) => `
                  <button type="button" class="picked-tile word-chip ${
                    isCorrect ? "!border-emerald-500 !bg-emerald-500 !text-white" : "!border-amber-400 !bg-white text-slate-900"
                  }" data-pos="${pos}" ${game.locked ? "disabled" : ""}>
                    ${LQ.esc(chunks[cIdx])}
                  </button>`
                  )
                  .join("")
              : `<span class="text-amber-700/50 font-bold text-sm">Bấm vào các thẻ bên dưới để xếp câu...</span>`
          }
        </div>

        <!-- Preview Sentence -->
        ${builtSentence ? `<div class="text-sm font-bold text-slate-500 mb-4">Câu hiện tại: <span class="${isCorrect ? "text-emerald-700" : "text-slate-900"} font-black">${LQ.esc(builtSentence)}</span></div>` : ""}

        <!-- Source Word Bank -->
        <div class="flex flex-wrap gap-2.5 mb-6">
          ${chunks
            .map((ch, idx) => {
              const isUsed = game.reorderPicked.includes(idx);
              return `<button type="button" class="src-tile word-chip ${isUsed ? "used" : ""}" data-cidx="${idx}" ${game.locked ? "disabled" : ""}>${LQ.esc(ch)}</button>`;
            })
            .join("")}
        </div>

        ${
          !game.locked
            ? `<div class="flex items-center gap-3">
                <button type="button" id="submit-reorder-btn" class="px-8 py-3.5 rounded-2xl bg-amber-500 hover:bg-amber-600 text-white font-black text-base btn-3d" ${game.reorderPicked.length === 0 ? "disabled" : ""}>
                  Kiểm tra câu ↵
                </button>
                <button type="button" id="reset-reorder-btn" class="px-4 py-3.5 rounded-2xl bg-slate-100 hover:bg-slate-200 text-slate-600 font-bold text-sm">
                  🔄 Xếp lại
                </button>
              </div>`
            : ""
        }
      `;
    }

    // --- 6. REWRITE (Master Rewrite Boss) ---
    else if (q.game_type === "rewrite") {
      const kw = (q.extra_data && q.extra_data.keyword) || "";
      bodyHtml = `
        <div class="p-5 rounded-2xl bg-orange-50/70 border-2 border-orange-200 mb-5 space-y-2.5">
          <div class="flex items-center justify-between flex-wrap gap-2">
            <span class="text-xs font-black uppercase text-orange-700">👑 Câu gốc (#${q.q_number})</span>
            ${kw ? `<span id="kw-badge" class="px-3.5 py-1 rounded-xl ${isCorrect ? "bg-emerald-600" : "bg-orange-600"} text-white font-black text-xs tracking-wider">${isCorrect ? "✓ " : "TỪ BẮT BUỘC: "}${LQ.esc(kw)}</span>` : ""}
          </div>
          <div class="text-xl font-extrabold text-slate-900">${LQ.esc(q.prompt)}</div>
        </div>

        <form id="text-ans-form" class="space-y-3">
          <div class="relative">
            <input id="ans-input-1" type="text" autocomplete="off" placeholder="Viết lại câu (giữ nguyên từ ${LQ.esc(kw)}) rồi bấm Enter..."
              value="${LQ.esc(game.lastTyped || "")}" ${game.locked ? "readonly" : ""}
              class="w-full px-4 py-4 pr-11 rounded-2xl border-2 border-slate-300 focus:border-orange-500 focus:outline-none text-base sm:text-lg font-bold text-slate-900 transition ${inpStateCls}" />
            ${isCorrect ? `<span class="absolute right-3.5 top-1/2 -translate-y-1/2 text-emerald-600 font-black text-2xl">✓</span>` : ""}
            ${isWrong ? `<span class="absolute right-3.5 top-1/2 -translate-y-1/2 text-rose-600 font-black text-2xl">✕</span>` : ""}
          </div>
          ${
            !game.locked
              ? `<button type="submit" class="px-8 py-3.5 rounded-2xl bg-gradient-to-r from-orange-500 to-rose-500 text-white font-black text-base btn-3d">Chốt đáp án ↵</button>`
              : ""
          }
        </form>
      `;
    }

    // Streamlined Feedback Banner
    let feedbackHtml = "";
    if (game.locked && game.feedback) {
      const fb = game.feedback;
      feedbackHtml = `
        <div class="mt-5 p-4 rounded-2xl border-2 anim-pop ${
          fb.is_correct ? "bg-emerald-50 border-emerald-400" : "bg-rose-50 border-rose-300 anim-shake"
        }">
          <div class="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div class="space-y-1 min-w-0">
              <div class="flex items-center gap-2 flex-wrap">
                <span class="font-black text-base ${fb.is_correct ? "text-emerald-800" : "text-rose-800"}">
                  ${fb.is_correct ? `✅ Chính xác! +${fb.xp_delta} XP` : "❌ Chưa chính xác!"}
                </span>
                ${fb.is_correct && autoNextEnabled ? `<span class="text-[11px] font-bold text-emerald-700 animate-pulse">⚡ Đang tự chuyển câu...</span>` : ""}
              </div>
              ${
                !fb.is_correct
                  ? `<div class="text-sm font-bold text-slate-800">
                      Đáp án đúng: <span class="text-emerald-700 font-black">${LQ.esc(fb.correct_answer)}</span>
                      ${fb.full_corrected ? `<div class="text-xs text-emerald-800 mt-0.5">Câu đúng: <strong>${LQ.esc(fb.full_corrected)}</strong></div>` : ""}
                    </div>`
                  : ""
              }
              ${fb.explanation ? `<div class="text-xs sm:text-sm text-slate-700">💡 <strong>Căn cứ:</strong> ${LQ.esc(fb.explanation)}</div>` : ""}
            </div>
            <button id="next-q-btn" class="px-5 py-2.5 rounded-xl text-white font-black text-sm shrink-0 btn-3d flex items-center justify-center gap-2 ${
              fb.is_correct ? "bg-emerald-600" : "bg-rose-600"
            }">
              <span>${game.idx + 1 < total ? "Tiếp tục →" : "Kết quả 🏆"}</span>
              <span class="kbd-hint hidden sm:inline-flex">Enter / Space / →</span>
            </button>
          </div>
        </div>
      `;
    }

    document.getElementById("app").innerHTML = `
      <div class="min-h-screen flex flex-col">
        <!-- Game HUD -->
        <header class="sticky top-0 z-30 bg-white border-b-2 border-slate-200 px-4 py-3">
          <div class="max-w-4xl mx-auto flex items-center gap-2.5 sm:gap-4">
            <button id="quit-game" class="px-3 py-1.5 rounded-xl bg-slate-100 hover:bg-slate-200 font-bold text-xs text-slate-700 shrink-0">✕ Thoát</button>
            <div class="flex-1 min-w-0">
              <div class="flex justify-between text-[11px] font-extrabold text-slate-500 mb-1">
                <span class="truncate">${LQ.esc(game.lesson_code)} · ${LQ.esc(game.section.title_vi)}</span>
                <span class="shrink-0 ml-2">Câu ${game.idx + 1} / ${total}</span>
              </div>
              <div class="h-3 rounded-full bg-slate-100 overflow-hidden border border-slate-200">
                <div class="h-full rounded-full transition-all duration-300" style="width:${pct}%; background:${LQ.esc(game.theme_color)}"></div>
              </div>
            </div>
            <button id="toggle-autonext" title="Tự động chuyển sang câu tiếp theo sau khi trả lời đúng"
              class="px-2.5 py-1.5 rounded-xl border-2 text-[11px] font-extrabold shrink-0 transition ${
                autoNextEnabled
                  ? "bg-emerald-100 border-emerald-400 text-emerald-800"
                  : "bg-slate-50 border-slate-200 text-slate-500 hover:border-slate-300"
              }">
              ⚡ ${autoNextEnabled ? "Tự chuyển: BẬT" : "Tự chuyển"}
            </button>
            ${
              game.combo >= 2
                ? `<div class="px-2.5 py-1 rounded-xl bg-orange-500 text-white font-black text-xs anim-combo shrink-0">🔥 x${game.combo}</div>`
                : ""
            }
            <div class="px-2.5 py-1.5 rounded-xl bg-amber-100 text-amber-800 font-black text-xs shrink-0">+${game.xp} XP</div>
          </div>
        </header>

        <!-- Question Card -->
        <main class="max-w-4xl w-full mx-auto px-4 py-6 sm:py-8 flex-1">
          <div class="card-game p-6 sm:p-8 anim-pop">
            <div class="flex items-center justify-between gap-2 mb-5">
              <span class="px-3 py-1 rounded-xl text-xs font-black ${gm.badgeBg}">${gm.icon} ${gm.label} · ${LQ.esc(q.skill_tag)}</span>
              ${q.wrong_count ? `<span class="px-2.5 py-1 rounded-lg bg-rose-100 text-rose-700 text-xs font-extrabold">Đã từng sai ${q.wrong_count} lần</span>` : ""}
            </div>

            ${bodyHtml}
            ${feedbackHtml}
          </div>
        </main>
      </div>
    `;

    // Bind Quit & Auto-Next Toggle
    document.getElementById("quit-game").onclick = () => {
      clearGameKeyListener();
      if (game.mode === "quest" && game.lesson_id) openLessonMap(game.lesson_id);
      else loadAndRenderHome();
    };
    document.getElementById("toggle-autonext").onclick = () => {
      autoNextEnabled = !autoNextEnabled;
      localStorage.setItem("lq_autonext", autoNextEnabled ? "1" : "0");
      SoundFX.click();
      LQ.toast(autoNextEnabled ? "Đã bật Tự chuyển câu khi làm đúng ⚡" : "Đã tắt Tự chuyển câu (dùng Enter / Space / → để chuyển)", "info");
      renderQuestionArena();
    };

    // Bind Next Button + Universal Keyboard Advance (Enter, Space, ArrowRight, Tab)
    if (game.locked) {
      const nextBtn = document.getElementById("next-q-btn");
      const advance = () => {
        clearGameKeyListener();
        SoundFX.click();
        game.idx++;
        game.locked = false;
        game.lockedAt = 0;
        game.feedback = null;
        game.lastPicked = "";
        game.lastTyped = "";
        game.lastTypedParts = ["", ""];
        game.reorderPicked = [];
        game.errSelectedIndices = [];
        game.errFullMode = false;
        game.qStartedAt = Date.now();
        renderQuestionArena();
      };
      if (nextBtn) nextBtn.onclick = advance;

      // Blur any focused readonly input so Space/ArrowRight never scrolls/edits
      if (document.activeElement && document.activeElement.blur) {
        document.activeElement.blur();
      }

      keydownHandler = (e) => {
        if (Date.now() - (game.lockedAt || 0) < 120) return;
        if (e.key === "Enter" || e.key === " " || e.key === "ArrowRight" || e.key === "Tab") {
          e.preventDefault();
          advance();
        }
      };
      window.addEventListener("keydown", keydownHandler);

      // Optional auto-advance after brief green flash when correct
      if (autoNextEnabled && isCorrect) {
        autoAdvanceTimer = setTimeout(() => advance(), 850);
      }
      return;
    }

    // Mode-specific event bindings
    if (q.game_type === "mcq") {
      document.querySelectorAll(".option-tile").forEach((btn) => {
        btn.onclick = () => submitSingleAnswer(btn.dataset.opt);
      });
      keydownHandler = (e) => {
        const map = { "1": "A", "2": "B", "3": "C", "4": "D", a: "A", b: "B", c: "C", d: "D" };
        const k = map[e.key.toLowerCase()];
        if (k) {
          e.preventDefault();
          const btn = document.querySelector(`.option-tile[data-opt="${k}"]`);
          if (btn && !btn.disabled) submitSingleAnswer(k);
        }
      };
      window.addEventListener("keydown", keydownHandler);
    } else if (q.game_type === "word_form" || q.game_type === "verb_form" || q.game_type === "rewrite") {
      const inp1 = document.getElementById("ans-input-1");
      const inp2 = document.getElementById("ans-input-2");
      if (inp1) inp1.focus();

      // Smooth Enter in blank 1 -> jumps to blank 2 if dual-blank!
      if (inp1 && inp2) {
        inp1.onkeydown = (e) => {
          if (e.key === "Enter" && !inp2.value.trim()) {
            e.preventDefault();
            inp2.focus();
          }
        };
      }

      // Live keyword indicator for rewrite
      if (q.game_type === "rewrite" && inp1 && q.extra_data && q.extra_data.keyword) {
        const kw = q.extra_data.keyword.toLowerCase();
        const badge = document.getElementById("kw-badge");
        inp1.oninput = () => {
          const hasKw = inp1.value.toLowerCase().includes(kw);
          if (badge) {
            badge.className = hasKw
              ? "px-3.5 py-1 rounded-xl bg-emerald-600 text-white font-black text-xs tracking-wider"
              : "px-3.5 py-1 rounded-xl bg-orange-600 text-white font-black text-xs tracking-wider";
            badge.textContent = hasKw ? `✓ ĐÃ DÙNG: ${q.extra_data.keyword}` : `TỪ BẮT BUỘC: ${q.extra_data.keyword}`;
          }
        };
      }

      const form = document.getElementById("text-ans-form");
      if (form) {
        form.onsubmit = (e) => {
          e.preventDefault();
          if (inp2) {
            const v1 = inp1.value.trim();
            const v2 = inp2.value.trim();
            if (!v1 || !v2) {
              LQ.toast("Vui lòng điền đủ cả 2 chỗ trống!", "warning");
              return;
            }
            game.lastTypedParts = [v1, v2];
            submitSingleAnswer(`${v1} ... ${v2}`);
          } else {
            const v = inp1.value.trim();
            if (!v) {
              LQ.toast("Hãy nhập câu trả lời của bạn trước nhé!", "warning");
              return;
            }
            game.lastTyped = v;
            submitSingleAnswer(v);
          }
        };
      }
    } else if (q.game_type === "error_fix") {
      const toggleBtn = document.getElementById("toggle-err-mode");
      if (toggleBtn) {
        toggleBtn.onclick = () => {
          game.errFullMode = !game.errFullMode;
          renderQuestionArena();
          const inp = document.getElementById("ans-input-1");
          if (inp) inp.focus();
        };
      }
      document.querySelectorAll(".err-token").forEach((btn) => {
        btn.onclick = () => {
          SoundFX.click();
          const i = Number(btn.dataset.tidx);
          const pos = game.errSelectedIndices.indexOf(i);
          if (pos >= 0) {
            game.errSelectedIndices.splice(pos, 1);
          } else {
            game.errSelectedIndices.push(i);
          }
          renderQuestionArena();
          const inp = document.getElementById("ans-input-1");
          if (inp) inp.focus();
        };
      });
      const form = document.getElementById("text-ans-form");
      if (form) {
        form.onsubmit = (e) => {
          e.preventDefault();
          const inp1 = document.getElementById("ans-input-1");
          const val = inp1.value.trim();
          game.lastTyped = val;
          if (game.errFullMode) {
            if (!val) {
              LQ.toast("Hãy nhập cả câu đã sửa!", "warning");
              return;
            }
            submitSingleAnswer(JSON.stringify({ full_sentence: val }));
          } else {
            if (!game.errSelectedIndices.length) {
              LQ.toast("Bước 1: Hãy bấm chọn từ bị sai trong câu trước nhé!", "warning");
              return;
            }
            if (!val) {
              LQ.toast("Bước 2: Hãy nhập từ/cụm sửa đúng!", "warning");
              return;
            }
            const tokens = q.prompt.split(/\s+/);
            const selected = game.errSelectedIndices
              .slice()
              .sort((a, b) => a - b)
              .map((i) => tokens[i].replace(/[.,!?;:]+$/, ""))
              .join(" ");
            submitSingleAnswer(JSON.stringify({ selected, correction: val }));
          }
        };
      }
    } else if (q.game_type === "reorder") {
      const chunks = (q.extra_data && q.extra_data.chunks) || [];
      document.querySelectorAll(".src-tile").forEach((btn) => {
        btn.onclick = () => {
          SoundFX.click();
          const cidx = Number(btn.dataset.cidx);
          if (!game.reorderPicked.includes(cidx)) {
            game.reorderPicked.push(cidx);
            renderQuestionArena();
          }
        };
      });
      document.querySelectorAll(".picked-tile").forEach((btn) => {
        btn.onclick = () => {
          SoundFX.click();
          const pos = Number(btn.dataset.pos);
          game.reorderPicked.splice(pos, 1);
          renderQuestionArena();
        };
      });
      document.getElementById("reset-reorder-btn").onclick = () => {
        game.reorderPicked = [];
        renderQuestionArena();
      };
      const submitReorder = () => {
        if (!game.reorderPicked.length) return;
        const sentence = buildReorderString(game.reorderPicked.map((i) => chunks[i]));
        submitSingleAnswer(sentence);
      };
      document.getElementById("submit-reorder-btn").onclick = submitReorder;
      keydownHandler = (e) => {
        if (e.key === "Enter" && game.reorderPicked.length > 0) {
          e.preventDefault();
          submitReorder();
        } else if (e.key === "Backspace" && game.reorderPicked.length > 0) {
          e.preventDefault();
          game.reorderPicked.pop();
          renderQuestionArena();
        }
      };
      window.addEventListener("keydown", keydownHandler);
    }
  }

  function buildReorderString(parts) {
    let out = "";
    parts.forEach((p, idx) => {
      if (idx === 0) out = p;
      else if (/^[.,?!;:]+$/.test(p)) out += p;
      else out += " " + p;
    });
    return out.trim();
  }

  function highlightBlanks(text, filledCorrect = "") {
    if (filledCorrect) {
      return LQ.esc(text).replace(
        /_{3,}/,
        `<span class="inline-block px-3 py-0.5 mx-1 rounded-lg bg-emerald-500 text-white font-black shadow-sm anim-pop">${LQ.esc(filledCorrect)} ✓</span>`
      );
    }
    return LQ.esc(text).replace(/_{3,}/g, `<span class="inline-block px-3 py-0.5 mx-1 rounded-lg bg-teal-50 border-b-4 border-teal-400 text-teal-700 font-black">______</span>`);
  }

  async function submitSingleAnswer(answerStr) {
    if (game.locked) return;
    const q = game.questions[game.idx];
    game.locked = true;
    game.lockedAt = Date.now();
    game.lastPicked = answerStr;
    const spent = Date.now() - game.qStartedAt;

    try {
      const res = await LQ.api("/api/play/check", {
        method: "POST",
        body: JSON.stringify({
          question_id: q.id,
          answer: answerStr,
          time_spent_ms: spent,
          combo: game.combo,
          activity_label: `Đang làm ${game.lesson_code} • ${q.skill_tag} (Câu ${game.idx + 1}/${game.questions.length})`,
        }),
      });
      if (res.log_id) game.logIds.push(res.log_id);
      if (res.is_correct) {
        game.score++;
        game.combo++;
        game.maxCombo = Math.max(game.maxCombo, game.combo);
        game.xp += res.xp_delta;
        SoundFX.correct(game.combo);
      } else {
        game.combo = 0;
        SoundFX.wrong();
      }
      game.feedback = res;
      game.lockedAt = Date.now();
      renderQuestionArena();
    } catch (err) {
      game.locked = false;
      LQ.toast(err.message, "error");
    }
  }

  // -------------------------------------------------------------------------
  // 6. VICTORY / RESULT SCREEN
  // -------------------------------------------------------------------------
  async function finishGameSession() {
    clearGameKeyListener();
    const duration = Math.max(1, Math.round((Date.now() - game.startedAt) / 1000));
    let summary = {
      score: game.score,
      total_questions: game.questions.length,
      pct: Math.round((game.score / Math.max(1, game.questions.length)) * 100),
      stars: 0,
      xp_earned: game.xp,
      bonus_xp: 0,
      new_xp: LQ.state.student.xp,
      new_level: LQ.state.student.level,
      leveled_up: false,
    };

    try {
      summary = await LQ.api("/api/play/complete", {
        method: "POST",
        body: JSON.stringify({
          lesson_id: game.lesson_id,
          section_id: game.section ? game.section.id : null,
          mode: game.mode,
          score: game.score,
          total_questions: game.questions.length,
          xp_earned: game.xp,
          max_combo: game.maxCombo,
          duration_seconds: duration,
          log_ids: game.logIds,
        }),
      });
      LQ.state.student.xp = summary.new_xp;
      LQ.state.student.level = summary.new_level;
    } catch (err) {
      LQ.toast(err.message, "error");
    }

    if (summary.stars >= 2) {
      SoundFX.victory();
      LQ.launchConfetti();
    }

    const starsHtml = [1, 2, 3]
      .map((n) => `<span class="text-5xl ${n <= summary.stars ? "text-amber-400 drop-shadow" : "text-slate-200"}">★</span>`)
      .join("");

    // Refresh lessons list in background so next button / stars update
    LQ.api("/api/lessons")
      .then((r) => (LQ.state.lessons = r.lessons || []))
      .catch(() => {});

    document.getElementById("app").innerHTML = `
      ${renderNavbar()}
      <main class="max-w-2xl w-full mx-auto px-4 py-10 flex-1 flex items-center justify-center">
        <div class="card-game p-8 w-full text-center space-y-6 anim-pop">
          <div class="space-y-2">
            <div class="flex justify-center gap-2">${starsHtml}</div>
            <h1 class="text-3xl font-black text-slate-900">
              ${summary.pct >= 90 ? "Xuất sắc đỉnh cao! 🏆" : summary.pct >= 70 ? "Làm tốt lắm! 🌟" : summary.pct >= 40 ? "Cố gắng thêm chút nữa nhé! 💪" : "Ôn lại Bí kíp rồi phục thù nào! 🔥"}
            </h1>
            <p class="text-sm font-bold text-slate-500">${LQ.esc(game.lesson_code)} · ${LQ.esc(game.section.title_vi)}</p>
          </div>

          ${
            summary.leveled_up
              ? `<div class="p-4 rounded-2xl bg-gradient-to-r from-amber-400 to-orange-500 text-white font-black text-lg shadow-md">
                  🎊 THĂNG CẤP! Bạn đã đạt Level ${summary.new_level}!
                </div>`
              : ""
          }

          <div class="grid grid-cols-3 gap-3">
            <div class="p-4 rounded-2xl bg-emerald-50 border-2 border-emerald-200">
              <div class="text-2xl font-black text-emerald-700">${summary.score}/${summary.total_questions}</div>
              <div class="text-xs font-bold text-emerald-600">Đúng (${summary.pct}%)</div>
            </div>
            <div class="p-4 rounded-2xl bg-amber-50 border-2 border-amber-200">
              <div class="text-2xl font-black text-amber-700">+${summary.xp_earned}</div>
              <div class="text-xs font-bold text-amber-600">XP nhận được</div>
            </div>
            <div class="p-4 rounded-2xl bg-orange-50 border-2 border-orange-200">
              <div class="text-2xl font-black text-orange-700">x${game.maxCombo}</div>
              <div class="text-xs font-bold text-orange-600">Combo cao nhất</div>
            </div>
          </div>

          <div class="flex flex-wrap justify-center gap-3 pt-2">
            <button id="replay-btn" class="px-6 py-3 rounded-2xl bg-slate-100 hover:bg-slate-200 text-slate-800 font-black text-sm btn-3d">
              🔄 Chơi lại
            </button>
            <button id="back-map-btn" class="px-7 py-3 rounded-2xl text-white font-black text-sm btn-3d" style="background:${LQ.esc(game.theme_color)}">
              Tiếp tục chinh phục →
            </button>
          </div>
        </div>
      </main>
    `;

    bindNavbar();
    document.getElementById("replay-btn").onclick = () => {
      if (game.mode === "quest" && game.section && game.section.id) startSectionQuest(game.section.id);
      else if (game.mode === "boss") startBossFight(game.lesson_id);
      else startMistakesQuest();
    };
    document.getElementById("back-map-btn").onclick = async () => {
      await loadAndRenderHome();
      if (game.mode === "quest" && game.lesson_id) openLessonMap(game.lesson_id);
    };
  }

  // -------------------------------------------------------------------------
  // 7. LEADERBOARD & PERSONAL PROFILE
  // -------------------------------------------------------------------------
  async function renderLeaderboard(classFilter = "") {
    clearGameKeyListener();
    view = "leaderboard";
    LQ.setActivity("Đang xem Bảng xếp hạng");
    let board = [];
    let classes = [];
    try {
      const [bRes, cRes] = await Promise.all([
        LQ.api(`/api/leaderboard${classFilter ? "?class_name=" + encodeURIComponent(classFilter) : ""}`),
        LQ.api("/api/auth/student/classes"),
      ]);
      board = bRes.leaderboard || [];
      classes = cRes.classes || [];
    } catch (err) {
      LQ.toast(err.message, "error");
    }

    const myId = LQ.state.student.id;
    document.getElementById("app").innerHTML = `
      ${renderNavbar()}
      <main class="max-w-4xl w-full mx-auto px-4 py-6 space-y-5 flex-1 anim-pop">
        <div class="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 class="text-2xl font-black text-slate-900">🏆 Bảng Xếp Hạng Đấu Trường</h1>
            <p class="text-sm text-slate-500">Tích lũy XP và Combo để leo top toàn trường!</p>
          </div>
          <select id="lb-class-filter" class="px-4 py-2 rounded-xl border-2 border-slate-200 bg-white font-bold text-sm">
            <option value="">Tất cả các lớp</option>
            ${classes.map((c) => `<option value="${LQ.esc(c)}" ${c === classFilter ? "selected" : ""}>Lớp ${LQ.esc(c)}</option>`).join("")}
          </select>
        </div>

        <div class="card-game overflow-hidden">
          ${
            board.length
              ? `<div class="divide-y divide-slate-100">
                  ${board
                    .map((r) => {
                      const medal = r.rank === 1 ? "🥇" : r.rank === 2 ? "🥈" : r.rank === 3 ? "🥉" : `#${r.rank}`;
                      const isMe = r.id === myId;
                      return `
                        <div class="px-5 py-3.5 flex items-center justify-between gap-3 ${isMe ? "bg-teal-50/90" : "bg-white"}">
                          <div class="flex items-center gap-3.5">
                            <div class="w-9 text-center font-black text-lg ${r.rank <= 3 ? "" : "text-slate-400 text-sm"}">${medal}</div>
                            <div class="w-10 h-10 rounded-xl bg-slate-100 flex items-center justify-center text-2xl">${LQ.esc(r.avatar)}</div>
                            <div>
                              <div class="font-extrabold text-slate-900 text-sm sm:text-base">
                                ${LQ.esc(r.full_name)} ${isMe ? '<span class="ml-1 px-2 py-0.5 rounded-full bg-teal-600 text-white text-[10px]">Bạn</span>' : ""}
                              </div>
                              <div class="text-xs font-semibold text-slate-500">Lớp ${LQ.esc(r.class_name)} · Lv.${r.level} · Chính xác ${r.accuracy}%</div>
                            </div>
                          </div>
                          <div class="text-right">
                            <div class="font-black text-amber-600 text-base">${r.xp} XP</div>
                            <div class="text-[11px] font-bold text-slate-400">Combo x${r.best_combo}</div>
                          </div>
                        </div>
                      `;
                    })
                    .join("")}
                </div>`
              : `<div class="p-8 text-center text-slate-400 font-bold">Chưa có học sinh nào trên bảng xếp hạng.</div>`
          }
        </div>
      </main>
    `;
    bindNavbar();
    document.getElementById("lb-class-filter").onchange = (e) => renderLeaderboard(e.target.value);
  }

  async function renderProfile() {
    clearGameKeyListener();
    view = "profile";
    LQ.setActivity("Đang xem Hồ sơ kỹ năng cá nhân");
    try {
      profileData = await LQ.api("/api/student/profile");
    } catch (err) {
      LQ.toast(err.message, "error");
      return;
    }
    const s = profileData.student;
    const skills = profileData.skills || [];

    document.getElementById("app").innerHTML = `
      ${renderNavbar()}
      <main class="max-w-4xl w-full mx-auto px-4 py-6 space-y-6 flex-1 anim-pop">
        <div class="card-game p-6 flex flex-col sm:flex-row items-center justify-between gap-4">
          <div class="flex items-center gap-4">
            <div class="w-16 h-16 rounded-2xl bg-teal-50 border-2 border-teal-200 flex items-center justify-center text-4xl">${LQ.esc(s.avatar)}</div>
            <div>
              <h1 class="text-2xl font-black text-slate-900">${LQ.esc(s.full_name)}</h1>
              <p class="text-sm font-bold text-slate-500">Lớp ${LQ.esc(s.class_name)} · Level ${s.level} · ${s.xp} XP</p>
            </div>
          </div>
          <div class="flex gap-2">
            <button id="prof-mistakes-btn" class="px-4 py-2.5 rounded-xl bg-rose-600 text-white font-black text-xs btn-3d">
              🎯 Luyện Kho Lỗi Sai (${profileData.mistakes_count})
            </button>
          </div>
        </div>

        <!-- Skill Mastery -->
        <div class="card-game p-6 space-y-4">
          <h2 class="text-lg font-black text-slate-900">📊 Bản Đồ Kỹ Năng Của Bạn</h2>
          ${
            skills.length
              ? `<div class="space-y-3">
                  ${skills
                    .map((sk) => {
                      const barColor = sk.accuracy < 60 ? "bg-rose-500" : sk.accuracy < 80 ? "bg-amber-500" : "bg-emerald-500";
                      return `
                        <div>
                          <div class="flex justify-between text-xs font-extrabold mb-1">
                            <span class="text-slate-800">${LQ.esc(sk.skill_tag)}</span>
                            <span class="text-slate-500">${sk.correct}/${sk.total} đúng (${sk.accuracy}%)</span>
                          </div>
                          <div class="h-3 rounded-full bg-slate-100 overflow-hidden">
                            <div class="h-full rounded-full ${barColor}" style="width:${sk.accuracy}%"></div>
                          </div>
                        </div>
                      `;
                    })
                    .join("")}
                </div>`
              : `<p class="text-sm text-slate-400">Hãy hoàn thành một vài chặng chơi để mở khóa biểu đồ kỹ năng của bạn!</p>`
          }
        </div>
      </main>
    `;
    bindNavbar();
    document.getElementById("prof-mistakes-btn").onclick = () => startMistakesQuest();
  }

  return { mount };
})();
