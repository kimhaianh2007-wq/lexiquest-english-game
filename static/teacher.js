/**
 * LexiQuest Teacher Portal (hainguyen)
 * - Tab 1: Live Activity Radar & Class Weakness Overview (auto-refreshes every 10s)
 * - Tab 2: Student List + Deep-Dive Student Detail (Weakness Diagnosis, Wrong Answers Inspector, CSV Export)
 * - Tab 3: Upload Exam (PDF / DOCX / TXT) + Auto-Split into Game-Based Quests + Preview & Publish
 * - Tab 4: Permanent Lesson & Question Manager (Full CRUD stored in Neon PostgreSQL)
 */
window.TeacherApp = (function () {
  let activeTab = "overview"; // 'overview' | 'students' | 'student_detail' | 'upload' | 'lessons' | 'lesson_editor'
  let overviewData = null;
  let studentsList = [];
  let selectedStudentDetail = null;
  let studentWrongFilter = { lesson: "", skill: "" };
  let studentSearch = "";
  let studentClassFilter = "";
  let parsedPreview = null;
  let lessonsList = [];
  let editingLesson = null;
  let editingSectionId = null;
  let autoRefreshTimer = null;

  const GAME_TYPE_LABELS = {
    mcq: "⚡ Quiz Battle (Trắc nghiệm)",
    word_form: "🧪 Lò Biến Đổi Từ (Cấu tạo từ)",
    verb_form: "⚙️ Phòng Chia Động Từ",
    cloze: "📖 Ghép Từ Đoạn Văn (Cloze)",
    error_fix: "🔍 Thám Tử Bắt Lỗi (Sửa lỗi)",
    reorder: "🧩 Ghép Thẻ Tạo Câu (Sắp xếp)",
    rewrite: "👑 Vua Viết Lại Câu (Rewrite)",
  };

  function stopAutoRefresh() {
    if (autoRefreshTimer) {
      clearInterval(autoRefreshTimer);
      autoRefreshTimer = null;
    }
  }

  function startAutoRefresh() {
    stopAutoRefresh();
    autoRefreshTimer = setInterval(() => {
      if (LQ.state.role === "teacher" && activeTab === "overview") {
        loadOverview(true);
      }
    }, 10000);
  }

  async function mount() {
    activeTab = "overview";
    startAutoRefresh();
    await loadOverview(false);
  }

  function renderShell(contentHtml) {
    const t = LQ.state.teacher || { display_name: "Giáo viên", username: "hainguyen" };
    const dbBadge =
      overviewData && overviewData.kpi
        ? overviewData.kpi.db_engine
        : LQ.state.health && LQ.state.health.persistent
        ? "Neon PostgreSQL (Cố định)"
        : "Database Active";

    const tabs = [
      { id: "overview", label: "📡 Trực tiếp & Điểm yếu lớp" },
      { id: "students", label: "👥 Chi tiết Học sinh" },
      { id: "upload", label: "📤 Upload & Tự động chia đề" },
      { id: "lessons", label: "📚 Quản lý Bài học" },
    ];

    const currentGroup =
      activeTab === "student_detail"
        ? "students"
        : activeTab === "lesson_editor"
        ? "lessons"
        : activeTab;

    document.getElementById("app").innerHTML = `
      <div class="min-h-screen flex flex-col bg-slate-50">
        <!-- Top Teacher Bar -->
        <header class="sticky top-0 z-30 bg-slate-900 text-white border-b border-slate-800 shadow-md">
          <div class="max-w-7xl mx-auto px-4 py-3 flex flex-wrap items-center justify-between gap-3">
            <div class="flex items-center gap-3">
              <div class="w-10 h-10 rounded-xl bg-gradient-to-br from-indigo-500 to-violet-600 flex items-center justify-center text-xl shadow">👩‍🏫</div>
              <div>
                <div class="font-black text-base leading-none">LexiQuest · Cổng Giáo Viên</div>
                <div class="text-xs text-slate-400 mt-0.5 flex items-center gap-2">
                  <span>Tài khoản: <strong class="text-indigo-300">${LQ.esc(t.username)}</strong></span>
                  <span class="px-2 py-0.5 rounded-full bg-emerald-500/20 text-emerald-300 text-[10px] font-bold">🔒 ${LQ.esc(dbBadge)}</span>
                </div>
              </div>
            </div>

            <div class="flex items-center gap-2">
              <button id="tch-refresh-btn" class="px-3 py-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-xs font-bold text-slate-200 border border-slate-700">
                🔄 Làm mới
              </button>
              <button id="tch-logout-btn" class="px-3 py-1.5 rounded-xl bg-rose-600/90 hover:bg-rose-600 text-xs font-bold text-white">
                Đăng xuất
              </button>
            </div>
          </div>

          <!-- Nav Tabs -->
          <div class="max-w-7xl mx-auto px-4 flex gap-1 overflow-x-auto">
            ${tabs
              .map((tb) => {
                const active = currentGroup === tb.id;
                return `<button class="tch-tab px-4 py-2.5 text-xs sm:text-sm font-extrabold border-b-4 transition whitespace-nowrap ${
                  active ? "border-indigo-400 text-white" : "border-transparent text-slate-400 hover:text-slate-200"
                }" data-tab="${tb.id}">${tb.label}</button>`;
              })
              .join("")}
          </div>
        </header>

        <main class="max-w-7xl w-full mx-auto px-4 py-6 flex-1 space-y-6">
          ${contentHtml}
        </main>
      </div>
    `;

    document.getElementById("tch-logout-btn").onclick = () => LQ.logout();
    document.getElementById("tch-refresh-btn").onclick = () => reloadCurrentTab();
    document.querySelectorAll(".tch-tab").forEach((btn) => {
      btn.onclick = () => switchTab(btn.dataset.tab);
    });
  }

  async function switchTab(tab) {
    activeTab = tab;
    if (tab === "overview") await loadOverview(false);
    else if (tab === "students") await loadStudents();
    else if (tab === "upload") renderUploadStudio();
    else if (tab === "lessons") await loadLessons();
  }

  async function reloadCurrentTab() {
    if (activeTab === "overview") await loadOverview(false);
    else if (activeTab === "students") await loadStudents();
    else if (activeTab === "student_detail" && selectedStudentDetail) await openStudentDetail(selectedStudentDetail.student.id);
    else if (activeTab === "lessons") await loadLessons();
    else if (activeTab === "lesson_editor" && editingLesson) await openLessonEditor(editingLesson.id);
    else if (activeTab === "upload") renderUploadStudio();
  }

  // -------------------------------------------------------------------------
  // TAB 1: LIVE ACTIVITY RADAR & CLASS OVERVIEW
  // -------------------------------------------------------------------------
  async function loadOverview(silent = false) {
    try {
      overviewData = await LQ.api("/api/teacher/overview");
      renderOverview();
    } catch (err) {
      if (!silent) LQ.toast(err.message, "error");
    }
  }

  function renderOverview() {
    const kpi = overviewData.kpi;
    const feed = overviewData.live_feed || [];
    const skills = overviewData.skill_summary || [];
    const wrongs = overviewData.recent_mistakes || [];

    const html = `
      <!-- KPI Row -->
      <section class="grid grid-cols-2 lg:grid-cols-5 gap-4">
        <div class="bg-white rounded-2xl border-2 border-slate-200 p-4 shadow-sm">
          <div class="text-xs font-extrabold text-slate-400 uppercase">Đang Online 🟢</div>
          <div class="text-3xl font-black text-emerald-600 mt-1">${kpi.online_now} <span class="text-sm text-slate-400 font-bold">/ ${kpi.total_students} HS</span></div>
        </div>
        <div class="bg-white rounded-2xl border-2 border-slate-200 p-4 shadow-sm">
          <div class="text-xs font-extrabold text-slate-400 uppercase">Độ chính xác lớp</div>
          <div class="text-3xl font-black text-indigo-600 mt-1">${kpi.class_accuracy}%</div>
        </div>
        <div class="bg-white rounded-2xl border-2 border-slate-200 p-4 shadow-sm">
          <div class="text-xs font-extrabold text-slate-400 uppercase">Lượt hoàn thành chặng</div>
          <div class="text-3xl font-black text-slate-800 mt-1">${kpi.total_attempts}</div>
        </div>
        <div class="bg-white rounded-2xl border-2 border-slate-200 p-4 shadow-sm">
          <div class="text-xs font-extrabold text-slate-400 uppercase">Kho Bài & Câu hỏi</div>
          <div class="text-3xl font-black text-teal-700 mt-1">${kpi.total_lessons} <span class="text-sm text-slate-400 font-bold">bài · ${kpi.total_questions} câu</span></div>
        </div>
        <div class="bg-rose-50 rounded-2xl border-2 border-rose-200 p-4 shadow-sm col-span-2 lg:col-span-1">
          <div class="text-xs font-extrabold text-rose-600 uppercase">Điểm yếu nhất lớp</div>
          <div class="text-base font-black text-rose-800 mt-1.5 leading-snug">${LQ.esc(kpi.weakest_skill)}</div>
        </div>
      </section>

      <div class="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <!-- Live Radar -->
        <section class="lg:col-span-7 bg-white rounded-2xl border-2 border-slate-200 overflow-hidden shadow-sm">
          <div class="px-5 py-4 border-b border-slate-100 flex items-center justify-between">
            <div>
              <h2 class="font-black text-slate-900 text-base">📡 Theo dõi trực tiếp: Ai đang làm gì?</h2>
              <p class="text-xs text-slate-500">Tự động cập nhật mỗi 10 giây · Bấm vào học sinh để xem chi tiết lỗi sai</p>
            </div>
            <span class="px-2.5 py-1 rounded-full bg-emerald-100 text-emerald-700 text-[11px] font-black animate-pulse">LIVE</span>
          </div>
          <div class="divide-y divide-slate-100 max-h-[420px] overflow-y-auto">
            ${
              feed.length
                ? feed
                    .map((st) => {
                      const dot =
                        st.status === "online"
                          ? `<span class="inline-block w-2.5 h-2.5 rounded-full bg-emerald-500 ring-4 ring-emerald-100"></span>`
                          : st.status === "recent"
                          ? `<span class="inline-block w-2.5 h-2.5 rounded-full bg-amber-400"></span>`
                          : `<span class="inline-block w-2.5 h-2.5 rounded-full bg-slate-300"></span>`;
                      return `
                        <button type="button" class="inspect-student-btn w-full px-5 py-3.5 hover:bg-indigo-50/60 transition flex items-center justify-between gap-3 text-left" data-sid="${st.id}">
                          <div class="flex items-center gap-3 min-w-0">
                            ${dot}
                            <div class="text-2xl shrink-0">${LQ.esc(st.avatar)}</div>
                            <div class="min-w-0">
                              <div class="font-extrabold text-slate-900 text-sm flex items-center gap-2">
                                <span class="truncate">${LQ.esc(st.full_name)}</span>
                                <span class="px-2 py-0.5 rounded-md bg-slate-100 text-slate-600 text-[11px] font-bold">Lớp ${LQ.esc(st.class_name)}</span>
                              </div>
                              <div class="text-xs text-indigo-700 font-semibold truncate mt-0.5">${LQ.esc(st.current_activity)}</div>
                            </div>
                          </div>
                          <div class="text-right shrink-0">
                            <div class="text-xs font-black ${st.accuracy < 60 && st.total_answered > 0 ? "text-rose-600" : "text-slate-700"}">${st.accuracy}% đúng</div>
                            <div class="text-[11px] text-slate-400">${LQ.formatTimeAgo(st.seconds_ago)}</div>
                          </div>
                        </button>
                      `;
                    })
                    .join("")
                : `<div class="p-8 text-center text-slate-400 text-sm font-semibold">Chưa có học sinh nào đăng nhập. Hãy gửi đường link website cho học sinh!</div>`
            }
          </div>
        </section>

        <!-- Class Skill Weakness Chart -->
        <section class="lg:col-span-5 bg-white rounded-2xl border-2 border-slate-200 p-5 shadow-sm space-y-4">
          <div>
            <h2 class="font-black text-slate-900 text-base">📉 Bản đồ điểm yếu toàn lớp</h2>
            <p class="text-xs text-slate-500">Xếp từ kỹ năng học sinh hay sai nhất đến vững nhất</p>
          </div>
          ${
            skills.length
              ? `<div class="space-y-3">
                  ${skills
                    .map((sk) => {
                      const color = sk.accuracy < 60 ? "bg-rose-500" : sk.accuracy < 80 ? "bg-amber-500" : "bg-emerald-500";
                      const badge = sk.accuracy < 60 ? "text-rose-700" : sk.accuracy < 80 ? "text-amber-700" : "text-emerald-700";
                      return `
                        <div>
                          <div class="flex justify-between text-xs font-extrabold mb-1">
                            <span class="text-slate-800">${LQ.esc(sk.skill_tag)}</span>
                            <span class="${badge}">${sk.accuracy}% <span class="text-slate-400 font-semibold">(${sk.wrong} sai / ${sk.total} lượt)</span></span>
                          </div>
                          <div class="h-2.5 rounded-full bg-slate-100 overflow-hidden">
                            <div class="h-full rounded-full ${color}" style="width:${sk.accuracy}%"></div>
                          </div>
                        </div>
                      `;
                    })
                    .join("")}
                </div>`
              : `<div class="p-6 text-center text-slate-400 text-sm">Chưa có lượt làm bài nào để thống kê kỹ năng.</div>`
          }
        </section>
      </div>

      <!-- Recent Class Mistakes Feed -->
      <section class="bg-white rounded-2xl border-2 border-slate-200 overflow-hidden shadow-sm">
        <div class="px-5 py-4 border-b border-slate-100">
          <h2 class="font-black text-slate-900 text-base">🚨 Các lỗi sai mới phát sinh trong lớp</h2>
        </div>
        ${
          wrongs.length
            ? `<div class="overflow-x-auto">
                <table class="w-full text-left text-xs sm:text-sm">
                  <thead class="bg-slate-50 text-slate-500 uppercase text-[11px] font-extrabold">
                    <tr>
                      <th class="px-4 py-3">Học sinh</th>
                      <th class="px-4 py-3">Bài / Kỹ năng</th>
                      <th class="px-4 py-3">Câu hỏi</th>
                      <th class="px-4 py-3">HS trả lời</th>
                      <th class="px-4 py-3">Đáp án đúng & Căn cứ</th>
                    </tr>
                  </thead>
                  <tbody class="divide-y divide-slate-100">
                    ${wrongs
                      .map(
                        (w) => `
                      <tr class="hover:bg-slate-50">
                        <td class="px-4 py-3 whitespace-nowrap">
                          <button class="inspect-student-btn font-extrabold text-indigo-700 hover:underline text-left" data-sid="${w.student_id}">
                            ${LQ.esc(w.full_name)} <span class="text-slate-400 font-semibold">(${LQ.esc(w.class_name)})</span>
                          </button>
                        </td>
                        <td class="px-4 py-3 whitespace-nowrap">
                          <div class="font-bold text-slate-700">${LQ.esc(w.lesson_code)} · Phần ${LQ.esc(w.section_code || "")}</div>
                          <div class="text-[11px] text-slate-400">${LQ.esc(w.skill_tag)}</div>
                        </td>
                        <td class="px-4 py-3 max-w-xs"><span class="text-slate-400 font-bold">#${w.q_number}.</span> ${LQ.esc(w.prompt)}</td>
                        <td class="px-4 py-3 font-bold text-rose-600">${LQ.esc(w.student_answer || "(bỏ trống)")}</td>
                        <td class="px-4 py-3">
                          <div class="font-extrabold text-emerald-700">${LQ.esc(w.correct_answer)}</div>
                          ${w.explanation ? `<div class="text-[11px] text-slate-500 mt-0.5">${LQ.esc(w.explanation)}</div>` : ""}
                        </td>
                      </tr>
                    `
                      )
                      .join("")}
                  </tbody>
                </table>
              </div>`
            : `<div class="p-6 text-center text-slate-400 text-sm">Chưa có lỗi sai nào được ghi nhận.</div>`
        }
      </section>
    `;

    renderShell(html);
    document.querySelectorAll(".inspect-student-btn").forEach((b) => {
      b.onclick = () => openStudentDetail(Number(b.dataset.sid));
    });
  }

  // -------------------------------------------------------------------------
  // TAB 2: STUDENTS LIST & INDIVIDUAL WEAKNESS INSPECTOR
  // -------------------------------------------------------------------------
  async function loadStudents() {
    try {
      const params = new URLSearchParams();
      if (studentClassFilter) params.set("class_name", studentClassFilter);
      if (studentSearch) params.set("q", studentSearch);
      const res = await LQ.api(`/api/teacher/students?${params.toString()}`);
      studentsList = res.students || [];
      renderStudentsList();
    } catch (err) {
      LQ.toast(err.message, "error");
    }
  }

  function renderStudentsList() {
    const uniqueClasses = [...new Set(studentsList.map((s) => s.class_name).filter(Boolean))].sort();
    const html = `
      <div class="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 class="text-xl font-black text-slate-900">👥 Danh sách Học sinh & Điểm yếu (${studentsList.length})</h1>
          <p class="text-xs text-slate-500">Bấm "Xem chi tiết" để xem toàn bộ lỗi sai, phân tích điểm yếu và xuất báo cáo Excel cho từng học sinh.</p>
        </div>
        <div class="flex items-center gap-2">
          <input id="stu-search-inp" type="text" placeholder="Tìm theo tên hoặc lớp..." value="${LQ.esc(studentSearch)}"
            class="px-3.5 py-2 rounded-xl border-2 border-slate-200 bg-white text-sm font-semibold focus:border-indigo-500 focus:outline-none" />
          <select id="stu-class-sel" class="px-3.5 py-2 rounded-xl border-2 border-slate-200 bg-white text-sm font-bold">
            <option value="">Tất cả lớp</option>
            ${uniqueClasses.map((c) => `<option value="${LQ.esc(c)}" ${c === studentClassFilter ? "selected" : ""}>Lớp ${LQ.esc(c)}</option>`).join("")}
          </select>
        </div>
      </div>

      <div class="bg-white rounded-2xl border-2 border-slate-200 overflow-hidden shadow-sm">
        ${
          studentsList.length
            ? `<div class="overflow-x-auto">
                <table class="w-full text-left text-sm">
                  <thead class="bg-slate-50 text-slate-500 uppercase text-[11px] font-extrabold">
                    <tr>
                      <th class="px-4 py-3">Học sinh</th>
                      <th class="px-4 py-3">Trạng thái & Đang làm gì</th>
                      <th class="px-4 py-3">Tiến độ</th>
                      <th class="px-4 py-3">Điểm yếu nổi bật</th>
                      <th class="px-4 py-3 text-right">Thao tác</th>
                    </tr>
                  </thead>
                  <tbody class="divide-y divide-slate-100">
                    ${studentsList
                      .map(
                        (st) => `
                      <tr class="hover:bg-slate-50">
                        <td class="px-4 py-3.5">
                          <div class="flex items-center gap-2.5">
                            <span class="text-2xl">${LQ.esc(st.avatar)}</span>
                            <div>
                              <div class="font-extrabold text-slate-900">${LQ.esc(st.full_name)}</div>
                              <div class="text-xs text-slate-500 font-bold">Lớp ${LQ.esc(st.class_name)} · Lv.${st.level} · ${st.xp} XP</div>
                            </div>
                          </div>
                        </td>
                        <td class="px-4 py-3.5 max-w-xs">
                          <div class="flex items-center gap-1.5 text-xs font-extrabold ${
                            st.status === "online" ? "text-emerald-600" : st.status === "recent" ? "text-amber-600" : "text-slate-400"
                          }">
                            ${st.status === "online" ? "🟢 Đang Online" : st.status === "recent" ? "🟡 Vừa hoạt động" : "⚪ Ngoại tuyến"}
                            <span class="font-normal text-slate-400">· ${LQ.formatTimeAgo(st.seconds_ago)}</span>
                          </div>
                          <div class="text-xs text-slate-600 truncate mt-0.5">${LQ.esc(st.current_activity || "—")}</div>
                        </td>
                        <td class="px-4 py-3.5 whitespace-nowrap">
                          <div class="font-black ${st.accuracy < 60 && st.total_answered ? "text-rose-600" : "text-slate-800"}">${st.accuracy}% đúng</div>
                          <div class="text-xs text-slate-500">${st.total_answered} câu (${st.total_wrong} sai) · ${st.completed_quests} chặng</div>
                        </td>
                        <td class="px-4 py-3.5">
                          ${
                            st.weakest_skills && st.weakest_skills.length
                              ? `<div class="flex flex-wrap gap-1">
                                  ${st.weakest_skills
                                    .map((w) => `<span class="px-2 py-0.5 rounded-lg bg-rose-100 text-rose-700 text-[11px] font-extrabold">${LQ.esc(w.skill_tag)}: ${w.accuracy}%</span>`)
                                    .join("")}
                                </div>`
                              : `<span class="text-xs text-emerald-600 font-bold">${st.total_answered ? "Vững đều ✓" : "Chưa có dữ liệu"}</span>`
                          }
                        </td>
                        <td class="px-4 py-3.5 text-right whitespace-nowrap">
                          <button class="view-stu-btn px-3.5 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-extrabold btn-3d" data-sid="${st.id}">
                            Xem chi tiết lỗi sai →
                          </button>
                        </td>
                      </tr>
                    `
                      )
                      .join("")}
                  </tbody>
                </table>
              </div>`
            : `<div class="p-8 text-center text-slate-400 font-bold">Chưa tìm thấy học sinh nào.</div>`
        }
      </div>
    `;

    renderShell(html);
    document.getElementById("stu-search-inp").oninput = (e) => {
      studentSearch = e.target.value;
      clearTimeout(window._stuSearchT);
      window._stuSearchT = setTimeout(() => loadStudents(), 250);
    };
    document.getElementById("stu-class-sel").onchange = (e) => {
      studentClassFilter = e.target.value;
      loadStudents();
    };
    document.querySelectorAll(".view-stu-btn").forEach((b) => {
      b.onclick = () => openStudentDetail(Number(b.dataset.sid));
    });
  }

  async function openStudentDetail(studentId) {
    activeTab = "student_detail";
    studentWrongFilter = { lesson: "", skill: "" };
    try {
      selectedStudentDetail = await LQ.api(`/api/teacher/students/${studentId}`);
      renderStudentDetail();
    } catch (err) {
      LQ.toast(err.message, "error");
    }
  }

  function renderStudentDetail() {
    const d = selectedStudentDetail;
    const st = d.student;
    const skills = d.skills || [];
    const allWrongs = d.wrong_logs || [];
    const lessonProg = d.lesson_progress || [];

    const wrongLessons = [...new Set(allWrongs.map((w) => w.lesson_code))];
    const wrongSkills = [...new Set(allWrongs.map((w) => w.skill_tag))];
    const filteredWrongs = allWrongs.filter((w) => {
      if (studentWrongFilter.lesson && w.lesson_code !== studentWrongFilter.lesson) return false;
      if (studentWrongFilter.skill && w.skill_tag !== studentWrongFilter.skill) return false;
      return true;
    });

    const html = `
      <div class="flex flex-wrap items-center justify-between gap-3">
        <button id="back-students" class="px-4 py-2 rounded-xl bg-white border-2 border-slate-200 font-bold text-sm hover:bg-slate-100">
          ← Quay lại danh sách học sinh
        </button>
        <div class="flex items-center gap-2">
          <button id="export-stu-btn" class="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-extrabold text-xs btn-3d">
            📥 Xuất báo cáo Excel (CSV)
          </button>
          <button id="delete-stu-btn" class="px-3.5 py-2 rounded-xl bg-rose-100 hover:bg-rose-200 text-rose-700 font-extrabold text-xs">
            🗑️ Xóa học sinh
          </button>
        </div>
      </div>

      <!-- Student Header & Auto Diagnosis -->
      <div class="bg-white rounded-2xl border-2 border-slate-200 p-6 shadow-sm space-y-4">
        <div class="flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div class="flex items-center gap-4">
            <div class="w-16 h-16 rounded-2xl bg-indigo-50 border-2 border-indigo-200 flex items-center justify-center text-4xl">${LQ.esc(st.avatar)}</div>
            <div>
              <div class="flex items-center gap-2">
                <h1 class="text-2xl font-black text-slate-900">${LQ.esc(st.full_name)}</h1>
                <span class="px-2.5 py-0.5 rounded-lg bg-indigo-100 text-indigo-800 text-xs font-black">Lớp ${LQ.esc(st.class_name)}</span>
              </div>
              <div class="text-xs font-bold text-slate-500 mt-1">
                Trạng thái: ${st.status === "online" ? "🟢 Đang Online" : LQ.formatTimeAgo(st.seconds_ago)} · Hoạt động gần nhất: <strong class="text-indigo-700">${LQ.esc(st.current_activity || "—")}</strong>
              </div>
            </div>
          </div>
          <div class="grid grid-cols-3 gap-3 text-center">
            <div class="px-4 py-2.5 rounded-xl bg-slate-50 border border-slate-200">
              <div class="text-xl font-black text-indigo-700">${st.overall_accuracy}%</div>
              <div class="text-[11px] font-bold text-slate-500">Chính xác</div>
            </div>
            <div class="px-4 py-2.5 rounded-xl bg-rose-50 border border-rose-200">
              <div class="text-xl font-black text-rose-600">${st.total_wrong}</div>
              <div class="text-[11px] font-bold text-rose-500">Tổng lỗi sai</div>
            </div>
            <div class="px-4 py-2.5 rounded-xl bg-amber-50 border border-amber-200">
              <div class="text-xl font-black text-amber-600">${st.xp} XP</div>
              <div class="text-[11px] font-bold text-amber-600">Level ${st.level}</div>
            </div>
          </div>
        </div>

        <div class="p-4 rounded-xl bg-amber-50 border-2 border-amber-200 text-sm font-bold text-amber-900">
          🧠 <strong>Nhận xét tự động về điểm yếu:</strong> ${LQ.esc(d.diagnosis)}
        </div>
      </div>

      <!-- Skill Breakdown & Lesson Progress -->
      <div class="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div class="lg:col-span-7 bg-white rounded-2xl border-2 border-slate-200 p-5 shadow-sm space-y-3.5">
          <h2 class="font-black text-slate-900 text-base">🎯 Phân tích chi tiết từng kỹ năng (Xếp từ yếu nhất)</h2>
          ${
            skills.length
              ? skills
                  .map((sk) => {
                    const bar = sk.accuracy < 60 ? "bg-rose-500" : sk.accuracy < 80 ? "bg-amber-500" : "bg-emerald-500";
                    const pill = sk.accuracy < 60 ? "bg-rose-100 text-rose-700" : sk.accuracy < 80 ? "bg-amber-100 text-amber-800" : "bg-emerald-100 text-emerald-700";
                    return `
                      <div>
                        <div class="flex items-center justify-between text-xs font-extrabold mb-1">
                          <span class="text-slate-800">${LQ.esc(sk.skill_tag)}</span>
                          <div class="flex items-center gap-2">
                            <span class="text-slate-500">${sk.correct}/${sk.total} đúng (${sk.wrong} sai)</span>
                            <span class="px-2 py-0.5 rounded-md text-[10px] font-black ${pill}">${sk.accuracy}% · ${LQ.esc(sk.level_label)}</span>
                          </div>
                        </div>
                        <div class="h-3 rounded-full bg-slate-100 overflow-hidden">
                          <div class="h-full rounded-full ${bar}" style="width:${sk.accuracy}%"></div>
                        </div>
                      </div>
                    `;
                  })
                  .join("")
              : `<p class="text-sm text-slate-400">Học sinh chưa làm câu hỏi nào.</p>`
          }
        </div>

        <div class="lg:col-span-5 bg-white rounded-2xl border-2 border-slate-200 p-5 shadow-sm space-y-3">
          <h2 class="font-black text-slate-900 text-base">📘 Tiến độ theo từng Bài học</h2>
          ${lessonProg
            .map((lp) => {
              const pct = lp.total_q ? Math.round((lp.mastered_q / lp.total_q) * 100) : 0;
              return `
                <div class="p-3 rounded-xl bg-slate-50 border border-slate-200">
                  <div class="flex justify-between text-xs font-extrabold">
                    <span>${LQ.esc(lp.lesson_code)}: ${LQ.esc(lp.title_vi)}</span>
                    <span class="text-teal-700">${lp.mastered_q}/${lp.total_q} câu (${pct}%)</span>
                  </div>
                  <div class="h-2 rounded-full bg-slate-200 overflow-hidden mt-1.5">
                    <div class="h-full bg-teal-600 rounded-full" style="width:${pct}%"></div>
                  </div>
                </div>
              `;
            })
            .join("")}
        </div>
      </div>

      <!-- Detailed Wrong Answers Log -->
      <div class="bg-white rounded-2xl border-2 border-slate-200 overflow-hidden shadow-sm">
        <div class="px-5 py-4 border-b border-slate-100 flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 class="font-black text-slate-900 text-base">❌ Chi tiết toàn bộ câu làm sai (${filteredWrongs.length}/${allWrongs.length})</h2>
            <p class="text-xs text-slate-500">Hiển thị chính xác đáp án học sinh đã nhập/chọn so với đáp án đúng và căn cứ ngữ pháp</p>
          </div>
          <div class="flex gap-2">
            <select id="wf-lesson" class="px-3 py-1.5 rounded-xl border-2 border-slate-200 text-xs font-bold bg-white">
              <option value="">Tất cả bài</option>
              ${wrongLessons.map((l) => `<option value="${LQ.esc(l)}" ${l === studentWrongFilter.lesson ? "selected" : ""}>${LQ.esc(l)}</option>`).join("")}
            </select>
            <select id="wf-skill" class="px-3 py-1.5 rounded-xl border-2 border-slate-200 text-xs font-bold bg-white">
              <option value="">Tất cả kỹ năng</option>
              ${wrongSkills.map((s) => `<option value="${LQ.esc(s)}" ${s === studentWrongFilter.skill ? "selected" : ""}>${LQ.esc(s)}</option>`).join("")}
            </select>
          </div>
        </div>

        ${
          filteredWrongs.length
            ? `<div class="overflow-x-auto">
                <table class="w-full text-left text-xs sm:text-sm">
                  <thead class="bg-slate-50 text-slate-500 uppercase text-[11px] font-extrabold">
                    <tr>
                      <th class="px-4 py-3">Bài / Phần</th>
                      <th class="px-4 py-3">Câu hỏi</th>
                      <th class="px-4 py-3">Học sinh làm sai</th>
                      <th class="px-4 py-3">Đáp án đúng & Căn cứ</th>
                      <th class="px-4 py-3">Thời gian</th>
                    </tr>
                  </thead>
                  <tbody class="divide-y divide-slate-100">
                    ${filteredWrongs
                      .map(
                        (w) => `
                      <tr class="hover:bg-rose-50/30">
                        <td class="px-4 py-3 whitespace-nowrap">
                          <div class="font-extrabold text-slate-800">${LQ.esc(w.lesson_code)} · Phần ${LQ.esc(w.section_code || "")}</div>
                          <span class="px-2 py-0.5 rounded-md bg-slate-100 text-slate-600 text-[10px] font-bold">${LQ.esc(w.skill_tag)}</span>
                        </td>
                        <td class="px-4 py-3 max-w-sm"><span class="text-slate-400 font-bold">#${w.q_number}.</span> ${LQ.esc(w.prompt)}</td>
                        <td class="px-4 py-3">
                          <span class="px-2.5 py-1 rounded-lg bg-rose-100 text-rose-800 font-extrabold inline-block">${LQ.esc(w.student_answer || "(bỏ trống)")}</span>
                        </td>
                        <td class="px-4 py-3">
                          <div class="font-extrabold text-emerald-700">${LQ.esc(w.correct_answer)}</div>
                          ${w.explanation ? `<div class="text-[11px] text-slate-500 mt-0.5">💡 ${LQ.esc(w.explanation)}</div>` : ""}
                        </td>
                        <td class="px-4 py-3 text-xs text-slate-400 whitespace-nowrap">${LQ.esc(w.created_at)}</td>
                      </tr>
                    `
                      )
                      .join("")}
                  </tbody>
                </table>
              </div>`
            : `<div class="p-8 text-center text-slate-400 font-bold">Không có lỗi sai nào khớp bộ lọc! 🎉</div>`
        }
      </div>
    `;

    renderShell(html);
    document.getElementById("back-students").onclick = () => switchTab("students");
    document.getElementById("wf-lesson").onchange = (e) => {
      studentWrongFilter.lesson = e.target.value;
      renderStudentDetail();
    };
    document.getElementById("wf-skill").onchange = (e) => {
      studentWrongFilter.skill = e.target.value;
      renderStudentDetail();
    };
    document.getElementById("export-stu-btn").onclick = async () => {
      const btn = document.getElementById("export-stu-btn");
      btn.disabled = true;
      btn.textContent = "⏳ Đang xuất file...";
      try {
        const res = await fetch(`/api/teacher/students/${st.id}/export`, {
          headers: { Authorization: `Bearer ${LQ.state.token}` },
        });
        if (!res.ok) {
          throw new Error(`Lỗi tải báo cáo (${res.status})`);
        }
        const blob = await res.blob();
        const url = URL.createObjectURL(blob);
        const a = document.createElement("a");
        a.href = url;
        a.download = `BaoCao_${st.class_name}_${st.full_name.replace(/\s+/g, "_")}.csv`;
        document.body.appendChild(a);
        a.click();
        a.remove();
        setTimeout(() => URL.revokeObjectURL(url), 1000);
        LQ.toast("Đã xuất báo cáo Excel (.csv) thành công! 📥", "success");
      } catch (err) {
        LQ.toast(err.message, "error");
      } finally {
        btn.disabled = false;
        btn.textContent = "📥 Xuất báo cáo Excel (CSV)";
      }
    };
    document.getElementById("delete-stu-btn").onclick = async () => {
      if (!confirm(`Xóa vĩnh viễn tài khoản và toàn bộ lịch sử làm bài của ${st.full_name} (${st.class_name})?`)) return;
      try {
        await LQ.api(`/api/teacher/students/${st.id}`, { method: "DELETE" });
        LQ.toast("Đã xóa học sinh.", "success");
        switchTab("students");
      } catch (err) {
        LQ.toast(err.message, "error");
      }
    };
  }

  // -------------------------------------------------------------------------
  // TAB 3: UPLOAD EXAM & AUTO-SPLIT INTO GAME-BASED LEARNING
  // -------------------------------------------------------------------------
  function renderUploadStudio() {
    const html = `
      <div class="space-y-6">
        <div class="bg-gradient-to-r from-indigo-700 to-violet-700 text-white rounded-2xl p-6 shadow-md">
          <h1 class="text-2xl font-black">📤 Upload Đề & Tự Động Chia Thành Game-Based Learning</h1>
          <p class="text-indigo-100 text-sm mt-1">
            Tải lên file <strong>PDF, Word (.docx) hoặc Text (.txt)</strong> theo mẫu bài giảng (hoặc bất kỳ đề Tiếng Anh nào) + file <strong>Đáp án giáo viên</strong> (nếu có).
            Hệ thống sẽ tự động tách Lý thuyết (Bí kíp), tự chia các phần thành các chế độ chơi Game (Quiz Battle, Lò Biến Đổi Từ, Cloze Đoạn Văn, Bắt Lỗi Sai, Ghép Thẻ, Viết Lại Câu) và lưu <strong>cố định vĩnh viễn vào Neon PostgreSQL</strong>!
          </p>
        </div>

        <form id="upload-parse-form" class="bg-white rounded-2xl border-2 border-slate-200 p-6 shadow-sm space-y-5">
          <div class="grid grid-cols-1 md:grid-cols-2 gap-5">
            <div class="p-5 rounded-2xl border-2 border-dashed border-indigo-300 bg-indigo-50/40 space-y-2">
              <label class="block font-black text-indigo-900 text-sm">1. File Đề Bài / Bài Giảng * (.pdf, .docx, .txt)</label>
              <input id="up-exam-file" type="file" accept=".pdf,.docx,.txt" class="block w-full text-sm text-slate-600 file:mr-3 file:py-2 file:px-4 file:rounded-xl file:border-0 file:text-xs file:font-extrabold file:bg-indigo-600 file:text-white hover:file:bg-indigo-700" />
              <p class="text-xs text-slate-500">Hỗ trợ cả file 1 bài hoặc file gộp nhiều Lesson (như bộ Lesson 01–05).</p>
            </div>

            <div class="p-5 rounded-2xl border-2 border-dashed border-emerald-300 bg-emerald-50/40 space-y-2">
              <label class="block font-black text-emerald-900 text-sm">2. File Đáp Án Giáo Viên (tùy chọn — .pdf, .docx, .txt)</label>
              <input id="up-ans-file" type="file" accept=".pdf,.docx,.txt" class="block w-full text-sm text-slate-600 file:mr-3 file:py-2 file:px-4 file:rounded-xl file:border-0 file:text-xs file:font-extrabold file:bg-emerald-600 file:text-white hover:file:bg-emerald-700" />
              <p class="text-xs text-slate-500">Tự động ghép đáp án đúng & căn cứ giải thích tiếng Việt vào từng câu hỏi!</p>
            </div>
          </div>

          <div class="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label class="block text-xs font-extrabold text-slate-600 mb-1">Tên bài mặc định (nếu file không có dòng LESSON XX)</label>
              <input id="up-default-title" type="text" value="Lesson 06: New Topic" class="w-full px-3.5 py-2.5 rounded-xl border-2 border-slate-200 text-sm font-bold" />
            </div>
            <div>
              <label class="block text-xs font-extrabold text-slate-600 mb-1">Trình độ mặc định</label>
              <input id="up-default-level" type="text" value="A2–B1" class="w-full px-3.5 py-2.5 rounded-xl border-2 border-slate-200 text-sm font-bold" />
            </div>
          </div>

          <details class="bg-slate-50 rounded-xl p-4 border border-slate-200">
            <summary class="text-xs font-extrabold text-slate-600 cursor-pointer">Hoặc dán trực tiếp văn bản đề bài & đáp án (không cần upload file)</summary>
            <div class="grid grid-cols-1 md:grid-cols-2 gap-4 mt-3">
              <textarea id="up-exam-text" rows="5" placeholder="Dán nội dung đề bài vào đây..." class="w-full p-3 rounded-xl border border-slate-300 text-xs font-mono"></textarea>
              <textarea id="up-ans-text" rows="5" placeholder="Dán nội dung đáp án (nếu có) vào đây..." class="w-full p-3 rounded-xl border border-slate-300 text-xs font-mono"></textarea>
            </div>
          </details>

          <button type="submit" id="parse-btn" class="px-7 py-3.5 rounded-2xl bg-gradient-to-r from-indigo-600 to-violet-600 text-white font-black text-sm btn-3d">
            ⚡ Phân tích & Tự động chia Game-Based Learning
          </button>
        </form>

        <!-- Parsed Preview -->
        ${
          parsedPreview
            ? `
          <div class="bg-white rounded-2xl border-2 border-emerald-300 p-6 shadow-md space-y-5 anim-pop">
            <div class="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-4">
              <div>
                <div class="text-xs font-black uppercase text-emerald-700">✅ Đã tự động phân tích & chia đề thành công!</div>
                <h2 class="text-xl font-black text-slate-900">
                  Phát hiện ${parsedPreview.summary.lesson_count} Bài học · ${parsedPreview.summary.section_count} Chặng Game · ${parsedPreview.summary.question_count} Câu hỏi
                </h2>
              </div>
              <button id="commit-import-btn" class="px-6 py-3 rounded-2xl bg-emerald-600 hover:bg-emerald-700 text-white font-black text-sm btn-3d">
                💾 Lưu Vĩnh Viễn & Cập Nhật Lên Game 🚀
              </button>
            </div>

            <div class="space-y-5">
              ${parsedPreview.lessons
                .map(
                  (l, li) => `
                <div class="p-4 rounded-2xl border-2 border-slate-200 bg-slate-50/70 space-y-3">
                  <div class="grid grid-cols-1 sm:grid-cols-3 gap-3">
                    <div>
                      <label class="text-[11px] font-bold text-slate-500">Mã bài</label>
                      <input type="text" class="pv-lcode w-full px-3 py-1.5 rounded-lg border border-slate-300 text-sm font-black" data-li="${li}" value="${LQ.esc(l.lesson_code)}" />
                    </div>
                    <div>
                      <label class="text-[11px] font-bold text-slate-500">Tên Tiếng Việt</label>
                      <input type="text" class="pv-lvi w-full px-3 py-1.5 rounded-lg border border-slate-300 text-sm font-bold" data-li="${li}" value="${LQ.esc(l.title_vi)}" />
                    </div>
                    <div>
                      <label class="text-[11px] font-bold text-slate-500">Tên Tiếng Anh & Level</label>
                      <input type="text" class="pv-len w-full px-3 py-1.5 rounded-lg border border-slate-300 text-sm font-bold" data-li="${li}" value="${LQ.esc(l.title_en)}" />
                    </div>
                  </div>
                  <div class="text-xs font-bold text-teal-700">
                    📖 Bí kíp Ngữ pháp trích xuất: ${(l.theory && l.theory.grammar_cards ? l.theory.grammar_cards.length : 0)} thẻ ngữ pháp · ${(l.theory && l.theory.key_phrases ? l.theory.key_phrases.length : 0)} cụm từ trọng tâm
                  </div>

                  <div class="grid grid-cols-1 md:grid-cols-2 gap-3">
                    ${(l.sections || [])
                      .map(
                        (s, si) => `
                      <div class="p-3.5 rounded-xl bg-white border border-slate-200 space-y-2">
                        <div class="flex items-center justify-between gap-2">
                          <span class="font-black text-slate-900 text-sm">Phần ${LQ.esc(s.section_code)}: ${LQ.esc(s.title_vi)}</span>
                          <span class="px-2 py-0.5 rounded-md bg-indigo-100 text-indigo-800 text-[11px] font-black">${(s.questions || []).length} câu</span>
                        </div>
                        <div class="flex items-center gap-2">
                          <label class="text-[11px] font-bold text-slate-400">Chế độ Game:</label>
                          <select class="pv-gtype flex-1 px-2.5 py-1 rounded-lg border border-slate-300 text-xs font-bold" data-li="${li}" data-si="${si}">
                            ${Object.entries(GAME_TYPE_LABELS)
                              .map(([k, lbl]) => `<option value="${k}" ${k === s.game_type ? "selected" : ""}>${lbl}</option>`)
                              .join("")}
                          </select>
                        </div>
                        <div class="text-[11px] text-slate-500 truncate">
                          Ví dụ câu đầu: ${s.questions && s.questions[0] ? LQ.esc(s.questions[0].prompt) : "(trống)"}
                          ${s.questions && s.questions[0] && s.questions[0].correct_answer ? ` → <strong class="text-emerald-700">${LQ.esc(s.questions[0].correct_answer)}</strong>` : ""}
                        </div>
                      </div>
                    `
                      )
                      .join("")}
                  </div>
                </div>
              `
                )
                .join("")}
            </div>
          </div>
          `
            : ""
        }
      </div>
    `;

    renderShell(html);

    document.getElementById("upload-parse-form").onsubmit = async (e) => {
      e.preventDefault();
      const btn = document.getElementById("parse-btn");
      btn.disabled = true;
      btn.textContent = "Đang đọc file & tự động chia đề...";
      try {
        const fd = new FormData();
        const ef = document.getElementById("up-exam-file").files[0];
        const af = document.getElementById("up-ans-file").files[0];
        if (ef) fd.append("exam_file", ef);
        if (af) fd.append("answer_file", af);
        fd.append("exam_text", document.getElementById("up-exam-text").value);
        fd.append("answer_text", document.getElementById("up-ans-text").value);
        fd.append("default_title", document.getElementById("up-default-title").value);
        fd.append("default_level", document.getElementById("up-default-level").value);

        parsedPreview = await LQ.api("/api/teacher/upload/parse", { method: "POST", body: fd });
        LQ.toast(`Đã tách thành công ${parsedPreview.summary.question_count} câu hỏi! Hãy kiểm tra và bấm Lưu.`, "success");
        renderUploadStudio();
      } catch (err) {
        LQ.toast(err.message, "error");
        btn.disabled = false;
        btn.textContent = "⚡ Phân tích & Tự động chia Game-Based Learning";
      }
    };

    if (parsedPreview) {
      document.querySelectorAll(".pv-lcode").forEach((inp) => {
        inp.oninput = () => (parsedPreview.lessons[Number(inp.dataset.li)].lesson_code = inp.value);
      });
      document.querySelectorAll(".pv-lvi").forEach((inp) => {
        inp.oninput = () => (parsedPreview.lessons[Number(inp.dataset.li)].title_vi = inp.value);
      });
      document.querySelectorAll(".pv-len").forEach((inp) => {
        inp.oninput = () => (parsedPreview.lessons[Number(inp.dataset.li)].title_en = inp.value);
      });
      document.querySelectorAll(".pv-gtype").forEach((sel) => {
        sel.onchange = () => (parsedPreview.lessons[Number(sel.dataset.li)].sections[Number(sel.dataset.si)].game_type = sel.value);
      });

      document.getElementById("commit-import-btn").onclick = async () => {
        const btn = document.getElementById("commit-import-btn");
        btn.disabled = true;
        btn.textContent = "Đang lưu vào cơ sở dữ liệu...";
        try {
          await LQ.api("/api/teacher/lessons/import", {
            method: "POST",
            body: JSON.stringify({ lessons: parsedPreview.lessons }),
          });
          LQ.toast("🎉 Đã lưu vĩnh viễn và xuất bản lên Game cho học sinh!", "success");
          parsedPreview = null;
          switchTab("lessons");
        } catch (err) {
          LQ.toast(err.message, "error");
          btn.disabled = false;
          btn.textContent = "💾 Lưu Vĩnh Viễn & Cập Nhật Lên Game 🚀";
        }
      };
    }
  }

  // -------------------------------------------------------------------------
  // TAB 4: PERMANENT LESSON & QUESTION MANAGER (FULL CRUD)
  // -------------------------------------------------------------------------
  async function loadLessons() {
    try {
      const res = await LQ.api("/api/lessons");
      lessonsList = res.lessons || [];
      renderLessonsManager();
    } catch (err) {
      LQ.toast(err.message, "error");
    }
  }

  function renderLessonsManager() {
    const html = `
      <div class="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 class="text-xl font-black text-slate-900">📚 Quản lý Bài học & Kho Câu hỏi (${lessonsList.length} bài)</h1>
          <p class="text-xs text-slate-500">Mọi chỉnh sửa của bạn được lưu trực tiếp vào <strong>Neon PostgreSQL</strong> — cố định vĩnh viễn, không bao giờ bị reset!</p>
        </div>
        <button id="goto-upload-btn" class="px-5 py-2.5 rounded-xl bg-indigo-600 text-white font-black text-xs btn-3d">
          + Upload & Thêm Bài Mới 📤
        </button>
      </div>

      <div class="grid grid-cols-1 md:grid-cols-2 gap-4">
        ${lessonsList
          .map(
            (l) => `
          <div class="bg-white rounded-2xl border-2 border-slate-200 overflow-hidden shadow-sm flex flex-col">
            <div class="p-4 text-white flex items-center justify-between" style="background:${LQ.esc(l.theme_color)}">
              <div>
                <div class="text-xs font-black uppercase opacity-85">${LQ.esc(l.lesson_code)} · ${LQ.esc(l.level_tag)}</div>
                <div class="font-black text-lg">${LQ.esc(l.title_vi)}</div>
                <div class="text-xs opacity-90">${LQ.esc(l.title_en)}</div>
              </div>
              <span class="px-2.5 py-1 rounded-full text-[11px] font-black ${l.is_published ? "bg-white/25 text-white" : "bg-black/40 text-amber-200"}">
                ${l.is_published ? "Đang mở" : "Đang ẩn"}
              </span>
            </div>
            <div class="p-4 flex items-center justify-between gap-2 bg-white">
              <div class="text-xs font-bold text-slate-500">
                ${(l.sections || []).length} chặng game · <strong>${l.total_questions} câu hỏi</strong>
              </div>
              <div class="flex gap-2">
                <button class="toggle-pub-btn px-3 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-bold" data-id="${l.id}" data-pub="${l.is_published ? 1 : 0}">
                  ${l.is_published ? "Ẩn bài" : "Hiện bài"}
                </button>
                <button class="edit-lesson-btn px-3.5 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-extrabold" data-id="${l.id}">
                  ✏️ Sửa nội dung
                </button>
                <button class="del-lesson-btn px-2.5 py-1.5 rounded-lg bg-rose-50 hover:bg-rose-100 text-rose-600 text-xs font-bold" data-id="${l.id}" data-name="${LQ.esc(l.lesson_code)}">
                  🗑️
                </button>
              </div>
            </div>
          </div>
        `
          )
          .join("")}
      </div>
    `;

    renderShell(html);
    document.getElementById("goto-upload-btn").onclick = () => switchTab("upload");
    document.querySelectorAll(".edit-lesson-btn").forEach((b) => {
      b.onclick = () => openLessonEditor(Number(b.dataset.id));
    });
    document.querySelectorAll(".toggle-pub-btn").forEach((b) => {
      b.onclick = async () => {
        const lid = Number(b.dataset.id);
        const cur = b.dataset.pub === "1";
        await LQ.api(`/api/teacher/lessons/${lid}`, {
          method: "PUT",
          body: JSON.stringify({ is_published: !cur }),
        });
        LQ.toast(cur ? "Đã ẩn bài học khỏi học sinh." : "Đã mở bài học cho học sinh!", "success");
        loadLessons();
      };
    });
    document.querySelectorAll(".del-lesson-btn").forEach((b) => {
      b.onclick = async () => {
        if (!confirm(`Xóa vĩnh viễn bài ${b.dataset.name}? Hành động này không thể hoàn tác.`)) return;
        await LQ.api(`/api/teacher/lessons/${Number(b.dataset.id)}`, { method: "DELETE" });
        LQ.toast("Đã xóa bài học vĩnh viễn.", "success");
        loadLessons();
      };
    });
  }

  async function openLessonEditor(lessonId) {
    activeTab = "lesson_editor";
    try {
      const res = await LQ.api(`/api/teacher/lessons/${lessonId}/full`);
      editingLesson = res.lesson;
      if (!editingSectionId || !editingLesson.sections.some((s) => s.id === editingSectionId)) {
        editingSectionId = editingLesson.sections[0] ? editingLesson.sections[0].id : null;
      }
      renderLessonEditor();
    } catch (err) {
      LQ.toast(err.message, "error");
    }
  }

  function renderLessonEditor() {
    const l = editingLesson;
    const activeSec = (l.sections || []).find((s) => s.id === editingSectionId) || l.sections[0];

    const html = `
      <div class="flex flex-wrap items-center justify-between gap-3">
        <button id="back-lessons" class="px-4 py-2 rounded-xl bg-white border-2 border-slate-200 font-bold text-sm hover:bg-slate-100">
          ← Tất cả bài học
        </button>
        <span class="text-xs font-extrabold text-emerald-700 bg-emerald-50 border border-emerald-200 px-3 py-1.5 rounded-xl">
          💾 Mọi thay đổi được lưu cố định ngay lập tức
        </span>
      </div>

      <!-- Lesson Metadata Editor -->
      <form id="edit-lesson-meta" class="bg-white rounded-2xl border-2 border-slate-200 p-5 shadow-sm space-y-3">
        <div class="flex items-center justify-between">
          <h2 class="font-black text-slate-900">Thông tin chung của bài học</h2>
          <button type="submit" class="px-5 py-2 rounded-xl bg-indigo-600 text-white font-extrabold text-xs btn-3d">💾 Lưu thông tin bài</button>
        </div>
        <div class="grid grid-cols-1 sm:grid-cols-4 gap-3">
          <div>
            <label class="text-[11px] font-bold text-slate-500">Mã bài</label>
            <input id="el-code" type="text" value="${LQ.esc(l.lesson_code)}" class="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm font-black" />
          </div>
          <div>
            <label class="text-[11px] font-bold text-slate-500">Tiêu đề Tiếng Việt</label>
            <input id="el-vi" type="text" value="${LQ.esc(l.title_vi)}" class="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm font-bold" />
          </div>
          <div>
            <label class="text-[11px] font-bold text-slate-500">Tiêu đề Tiếng Anh</label>
            <input id="el-en" type="text" value="${LQ.esc(l.title_en)}" class="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm font-bold" />
          </div>
          <div>
            <label class="text-[11px] font-bold text-slate-500">Trình độ</label>
            <input id="el-lvl" type="text" value="${LQ.esc(l.level_tag)}" class="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm font-bold" />
          </div>
        </div>
      </form>

      <!-- Section Tabs -->
      <div class="flex gap-1.5 overflow-x-auto pb-1">
        ${(l.sections || [])
          .map(
            (s) => `
          <button class="sec-pick-btn px-3.5 py-2 rounded-xl text-xs font-extrabold border-2 whitespace-nowrap transition ${
            activeSec && s.id === activeSec.id
              ? "bg-indigo-600 border-indigo-600 text-white"
              : "bg-white border-slate-200 text-slate-700 hover:border-indigo-300"
          }" data-sec-id="${s.id}">
            Phần ${LQ.esc(s.section_code)}: ${LQ.esc(s.title_vi)} (${(s.questions || []).length})
          </button>
        `
          )
          .join("")}
      </div>

      ${
        activeSec
          ? `
        <div class="bg-white rounded-2xl border-2 border-slate-200 p-5 shadow-sm space-y-5">
          <div class="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-4">
            <div>
              <h3 class="font-black text-slate-900 text-base">Phần ${LQ.esc(activeSec.section_code)}: ${LQ.esc(activeSec.title_vi)}</h3>
              <p class="text-xs text-slate-500">Chế độ Game: <strong>${LQ.esc(GAME_TYPE_LABELS[activeSec.game_type] || activeSec.game_type)}</strong> · Kỹ năng thống kê: <strong>${LQ.esc(activeSec.skill_tag)}</strong></p>
            </div>
            <button id="add-q-btn" class="px-4 py-2 rounded-xl bg-emerald-600 text-white font-extrabold text-xs btn-3d">
              + Thêm câu hỏi mới
            </button>
          </div>

          <div class="space-y-3">
            ${(activeSec.questions || [])
              .map(
                (q) => `
              <div class="p-4 rounded-xl border border-slate-200 bg-slate-50/70 space-y-2.5" data-qid="${q.id}">
                <div class="flex items-start justify-between gap-2">
                  <div class="flex-1 space-y-2">
                    <div class="flex items-center gap-2">
                      <span class="px-2 py-0.5 rounded-md bg-slate-800 text-white text-xs font-black">#${q.q_number}</span>
                      <input type="text" class="q-prompt flex-1 px-3 py-1.5 rounded-lg border border-slate-300 bg-white text-sm font-bold" value="${LQ.esc(q.prompt)}" />
                    </div>
                    ${
                      activeSec.game_type === "mcq" && q.extra_data && q.extra_data.options
                        ? `<div class="grid grid-cols-2 sm:grid-cols-4 gap-2">
                            ${["A", "B", "C", "D"]
                              .map(
                                (k) => `
                              <div class="flex items-center gap-1">
                                <span class="text-xs font-black text-slate-500">${k}.</span>
                                <input type="text" class="q-opt-${k} w-full px-2 py-1 rounded-lg border border-slate-300 bg-white text-xs font-semibold" value="${LQ.esc(q.extra_data.options[k] || "")}" />
                              </div>
                            `
                              )
                              .join("")}
                          </div>`
                        : ""
                    }
                    <div class="grid grid-cols-1 sm:grid-cols-2 gap-2">
                      <div>
                        <label class="text-[10px] font-extrabold text-emerald-700 uppercase">Đáp án đúng</label>
                        <input type="text" class="q-ans w-full px-2.5 py-1.5 rounded-lg border border-emerald-300 bg-white text-xs font-black text-emerald-800" value="${LQ.esc(q.correct_answer)}" />
                      </div>
                      <div>
                        <label class="text-[10px] font-extrabold text-slate-500 uppercase">Giải thích / Căn cứ</label>
                        <input type="text" class="q-expl w-full px-2.5 py-1.5 rounded-lg border border-slate-300 bg-white text-xs font-semibold" value="${LQ.esc(q.explanation)}" />
                      </div>
                    </div>
                  </div>
                  <div class="flex flex-col gap-1.5 shrink-0">
                    <button class="save-q-btn px-3 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-extrabold" data-qid="${q.id}">💾 Lưu</button>
                    <button class="del-q-btn px-3 py-1.5 rounded-lg bg-rose-100 hover:bg-rose-200 text-rose-700 text-xs font-bold" data-qid="${q.id}">Xóa</button>
                  </div>
                </div>
              </div>
            `
              )
              .join("")}
          </div>
        </div>
      `
          : ""
      }
    `;

    renderShell(html);

    document.getElementById("back-lessons").onclick = () => switchTab("lessons");
    document.getElementById("edit-lesson-meta").onsubmit = async (e) => {
      e.preventDefault();
      await LQ.api(`/api/teacher/lessons/${l.id}`, {
        method: "PUT",
        body: JSON.stringify({
          lesson_code: document.getElementById("el-code").value.trim(),
          title_vi: document.getElementById("el-vi").value.trim(),
          title_en: document.getElementById("el-en").value.trim(),
          level_tag: document.getElementById("el-lvl").value.trim(),
        }),
      });
      LQ.toast("Đã lưu thông tin bài học vĩnh viễn! 💾", "success");
      openLessonEditor(l.id);
    };

    document.querySelectorAll(".sec-pick-btn").forEach((b) => {
      b.onclick = () => {
        editingSectionId = Number(b.dataset.secId);
        renderLessonEditor();
      };
    });

    if (activeSec) {
      document.getElementById("add-q-btn").onclick = async () => {
        const prompt = window.prompt("Nhập nội dung câu hỏi mới:");
        if (!prompt) return;
        const correct = window.prompt("Nhập đáp án đúng:") || "";
        const expl = window.prompt("Nhập giải thích / căn cứ (tùy chọn):") || "";
        const extra =
          activeSec.game_type === "mcq"
            ? { options: { A: "Option A", B: "Option B", C: "Option C", D: "Option D" } }
            : {};
        await LQ.api(`/api/teacher/sections/${activeSec.id}/questions`, {
          method: "POST",
          body: JSON.stringify({ prompt, correct_answer: correct, explanation: expl, extra_data: extra }),
        });
        LQ.toast("Đã thêm câu hỏi mới vĩnh viễn!", "success");
        openLessonEditor(l.id);
      };

      document.querySelectorAll(".save-q-btn").forEach((b) => {
        b.onclick = async () => {
          const qid = Number(b.dataset.qid);
          const card = b.closest(`[data-qid="${qid}"]`);
          const qObj = activeSec.questions.find((x) => x.id === qid);
          const newExtra = Object.assign({}, qObj.extra_data || {});
          if (activeSec.game_type === "mcq") {
            newExtra.options = {
              A: card.querySelector(".q-opt-A").value,
              B: card.querySelector(".q-opt-B").value,
              C: card.querySelector(".q-opt-C").value,
              D: card.querySelector(".q-opt-D").value,
            };
          }
          await LQ.api(`/api/teacher/questions/${qid}`, {
            method: "PUT",
            body: JSON.stringify({
              prompt: card.querySelector(".q-prompt").value.trim(),
              correct_answer: card.querySelector(".q-ans").value.trim(),
              explanation: card.querySelector(".q-expl").value.trim(),
              extra_data: newExtra,
            }),
          });
          LQ.toast(`Đã lưu câu #${qObj.q_number} vĩnh viễn! 💾`, "success");
        };
      });

      document.querySelectorAll(".del-q-btn").forEach((b) => {
        b.onclick = async () => {
          if (!confirm("Xóa vĩnh viễn câu hỏi này?")) return;
          await LQ.api(`/api/teacher/questions/${Number(b.dataset.qid)}`, { method: "DELETE" });
          LQ.toast("Đã xóa câu hỏi.", "success");
          openLessonEditor(l.id);
        };
      });
    }
  }

  return { mount, stopAutoRefresh };
})();
