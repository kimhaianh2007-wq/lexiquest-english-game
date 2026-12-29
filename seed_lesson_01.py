"""Lesson 01: School & free time (Trường học và sở thích) — 100 questions + Theory + Teacher Key."""


def _mcq(num, prompt, a, b, c, d, ans, expl):
    return {
        "q_number": num,
        "prompt": prompt,
        "extra_data": {"options": {"A": a, "B": b, "C": c, "D": d}},
        "correct_answer": ans,
        "explanation": expl,
    }


def _wf(num, prompt, root, ans, expl, hint=""):
    return {
        "q_number": num,
        "prompt": prompt,
        "extra_data": {"root_word": root, "hint": hint},
        "correct_answer": ans,
        "explanation": expl,
    }


def _vf(num, prompt, cue, ans, expl, blanks=1):
    return {
        "q_number": num,
        "prompt": prompt,
        "extra_data": {"cue": cue, "blanks": blanks},
        "correct_answer": ans,
        "explanation": expl,
    }


def _cloze(num, snippet, ans, expl):
    return {
        "q_number": num,
        "prompt": snippet,
        "extra_data": {"blank_number": num},
        "correct_answer": ans,
        "explanation": expl,
    }


def _err(num, prompt, err_text, corr, full_fixed, expl):
    return {
        "q_number": num,
        "prompt": prompt,
        "extra_data": {
            "error_text": err_text,
            "correction": corr,
            "full_corrected": full_fixed,
        },
        "correct_answer": f"{err_text} -> {corr}",
        "explanation": expl,
    }


def _reord(num, chunks, ans):
    return {
        "q_number": num,
        "prompt": " / ".join(chunks),
        "extra_data": {"chunks": chunks},
        "correct_answer": ans,
        "explanation": "Sắp xếp đúng trật tự ngữ pháp tiếng Anh.",
    }


def _rew(num, prompt, keyword, ans, expl, alts=None):
    return {
        "q_number": num,
        "prompt": prompt,
        "extra_data": {"keyword": keyword, "accepted_answers": [ans] + (alts or [])},
        "correct_answer": ans,
        "explanation": expl,
    }


def get_lesson_01():
    return {
        "lesson_code": "LESSON 01",
        "title_en": "School & free time",
        "title_vi": "Trường học và sở thích",
        "level_tag": "A2–B1",
        "theme_color": "#0f766e",
        "theory": {
            "grammar_cards": [
                {
                    "title": "Thói quen hay hành động đang diễn ra?",
                    "body": "Dùng hiện tại đơn cho lịch sinh hoạt. Với he, she, it, thêm -s hoặc -es. Dùng am/is/are + V-ing cho việc đang diễn ra lúc nói.",
                    "example": "Linh walks to school every day. Today, she is taking the bus.",
                },
                {
                    "title": "Chọn đúng dạng từ",
                    "body": "Tính từ mô tả danh từ hoặc đứng sau be. Trạng từ thường bổ nghĩa cho động từ hành động. Sau tính từ sở hữu, hãy tìm danh từ trung tâm.",
                    "example": "He is a careful reader. He reads carefully. His reading is improving.",
                },
                {
                    "title": "Động từ theo sau một động từ khác",
                    "body": "Sau can, must và trợ động từ does, dùng động từ nguyên mẫu không to. Enjoy và mind đi với V-ing. Want và would like đi với to V.",
                    "example": "Does he enjoy playing chess? He would like to enter a tournament.",
                },
                {
                    "title": "Thời gian và liên kết ý",
                    "body": "Dùng at với giờ, on với ngày, in với tháng. Because dẫn lý do, so dẫn kết quả. Khi đổi từ nối, kiểm tra xem vế nào nêu nguyên nhân.",
                    "example": "It was late, so we left. We left because it was late.",
                },
            ],
            "key_phrases": [
                {"en": "eager to", "vi": "háo hức làm gì"},
                {"en": "seek advice", "vi": "xin lời khuyên"},
                {"en": "at a steady pace", "vi": "với nhịp độ đều"},
                {"en": "be proud of", "vi": "tự hào về"},
            ],
            "guided_example": {
                "prompt": "We can have a picnic on Sunday. (ABOUT)",
                "answer": "How about having a picnic on Sunday?",
                "note": "Dùng How about + V-ing để đưa ra lời đề nghị. Giữ nguyên on Sunday.",
            },
            "references": "Destination B1 · Units 1, 3, 6 / Topical Grammar Practice 2 · Units 1–3 / 4000 Essential English Words 2 · Unit 1",
        },
        "sections": [
            {
                "section_code": "A",
                "title_vi": "Dạng từ",
                "instruction_vi": "Chọn một đáp án đúng nhất.",
                "game_type": "mcq",
                "skill_tag": "Dạng từ",
                "questions": [
                    _mcq(1, "Our new coach is very ______ with beginners.", "patiently", "patient", "patience", "patients", "B", "be + tính từ mô tả người"),
                    _mcq(2, "Minh answered the last question ______.", "correcting", "correctly", "correct", "correction", "B", "trạng từ bổ nghĩa cho answered"),
                    _mcq(3, "Her ______ to join our team surprised us.", "decided", "decisive", "decide", "decision", "D", "her + danh từ, decision to V"),
                    _mcq(4, "The library is a ______ place to study.", "quiet", "quietness", "quietly", "quieten", "A", "tính từ bổ nghĩa cho place"),
                    _mcq(5, "We need more ______ about the trip.", "information", "informative", "informed", "inform", "A", "danh từ không đếm được sau more"),
                    _mcq(6, "My sister is a talented chess ______.", "plays", "play", "playful", "player", "D", "danh từ chỉ người chơi cờ"),
                    _mcq(7, "Please read the rules ______ before you begin.", "careless", "carefully", "careful", "care", "B", "trạng từ chỉ cách đọc"),
                    _mcq(8, "The two timetables are completely ______.", "differently", "difference", "differ", "different", "D", "tính từ sau are completely"),
                    _mcq(9, "Learning to swim gave me more ______.", "confide", "confidence", "confident", "confidently", "B", "danh từ sau more"),
                    _mcq(10, "We usually ______ the teams by drawing names.", "choosing", "chosen", "choose", "choice", "C", "động từ chính sau trạng từ tần suất"),
                ],
            },
            {
                "section_code": "B",
                "title_vi": "Giới từ và cụm cố định",
                "instruction_vi": "Chọn một đáp án đúng nhất.",
                "game_type": "mcq",
                "skill_tag": "Giới từ & Cụm cố định",
                "questions": [
                    _mcq(11, "The school bus leaves ______ seven fifteen.", "on", "in", "at", "of", "C", "at + giờ cụ thể"),
                    _mcq(12, "We play badminton ______ Friday afternoons.", "on", "from", "at", "in", "A", "on + ngày hoặc buổi của ngày cụ thể"),
                    _mcq(13, "Our summer course starts ______ July.", "at", "on", "in", "of", "C", "in + tháng"),
                    _mcq(14, "You can borrow a dictionary ______ the library.", "into", "of", "from", "by", "C", "borrow something from"),
                    _mcq(15, "I am interested ______ learning chess.", "of", "with", "about", "in", "D", "be interested in"),
                    _mcq(16, "Is anyone good ______ drawing maps?", "of", "for", "at", "on", "C", "be good at"),
                    _mcq(17, "Please listen ______ the instructions first.", "at", "about", "to", "with", "C", "listen to"),
                    _mcq(18, "Mai goes to school ______ foot.", "on", "with", "in", "by", "A", "on foot"),
                    _mcq(19, "The sports hall is ______ the bank and the café.", "between", "through", "among", "over", "A", "between A and B"),
                    _mcq(20, "Who does this blue pencil case belong ______?", "with", "to", "of", "for", "B", "belong to"),
                ],
            },
            {
                "section_code": "C",
                "title_vi": "Từ nối và quan hệ ý nghĩa",
                "instruction_vi": "Chọn một đáp án đúng nhất.",
                "game_type": "mcq",
                "skill_tag": "Từ nối & Quan hệ ý nghĩa",
                "questions": [
                    _mcq(21, "I packed a coat ______ it was cold outside.", "but", "because", "so", "or", "B", "nêu lý do"),
                    _mcq(22, "The pool was closed, ______ we played tennis instead.", "although", "because", "or", "so", "D", "kết quả"),
                    _mcq(23, "I love singing, ______ I cannot play the guitar.", "because", "so", "if", "but", "D", "đối lập"),
                    _mcq(24, "Choose just one club. Would you prefer art ______ music?", "so", "or", "yet", "but", "B", "lựa chọn"),
                    _mcq(25, "______ I get home, the first thing I do is feed the cat.", "When", "But", "Or", "So", "A", "thời điểm"),
                    _mcq(26, "We can play outside ______ it stops raining.", "if", "so", "or", "but", "A", "điều kiện"),
                    _mcq(27, "Wash your hands ______ you eat your lunch.", "so", "before", "or", "but", "B", "hành động cần làm trước"),
                    _mcq(28, "I want to learn both chess ______ table tennis.", "but", "nor", "or", "and", "D", "both … and"),
                    _mcq(29, "______ she is only eight, she can beat me at chess.", "So", "And", "Although", "Because", "C", "nhượng bộ"),
                    _mcq(30, "Wait here ______ the bell rings. Then you may leave.", "but", "until", "so", "because", "B", "chờ đến một mốc"),
                ],
            },
            {
                "section_code": "D",
                "title_vi": "Thì và cấu trúc động từ",
                "instruction_vi": "Chọn một đáp án đúng nhất.",
                "game_type": "mcq",
                "skill_tag": "Thì & Cấu trúc động từ",
                "questions": [
                    _mcq(31, "My brother ______ his bike to school every day.", "ride", "rides", "is ride", "riding", "B", "chủ ngữ số ít, thói quen"),
                    _mcq(32, "Look! The dog ______ across the pitch.", "running", "runs", "run", "is running", "D", "đang diễn ra"),
                    _mcq(33, "Does Lan ______ her own lunch?", "make", "to make", "makes", "making", "A", "does + V"),
                    _mcq(34, "We enjoy ______ songs in English.", "sing", "sings", "singing", "to sing", "C", "enjoy + V-ing"),
                    _mcq(35, "I want ______ the school orchestra.", "joining", "joined", "join", "to join", "D", "want + to V"),
                    _mcq(36, "Our teacher can ______ three languages.", "to speak", "speaking", "speaks", "speak", "D", "can + V"),
                    _mcq(37, "Let's ______ a short break.", "take", "takes", "taking", "to take", "A", "let’s + V"),
                    _mcq(38, "There ______ two empty seats near the window.", "are", "has", "be", "is", "A", "danh từ số nhiều"),
                    _mcq(39, "My best friend ______ like noisy places.", "isn't", "not", "doesn't", "don't", "C", "phủ định hiện tại đơn"),
                    _mcq(40, "Please ______ your phone in your bag.", "keeping", "to keep", "keep", "keeps", "C", "mệnh lệnh"),
                ],
            },
            {
                "section_code": "E",
                "title_vi": "Cấu tạo từ",
                "instruction_vi": "Biến đổi từ gốc trong ngoặc để điền vào chỗ trống.",
                "game_type": "word_form",
                "skill_tag": "Cấu tạo từ",
                "questions": [
                    _wf(41, "We are getting ready for a singing ____________.", "COMPETE", "competition", "a + danh từ chỉ sự kiện"),
                    _wf(42, "Everyone welcomed the new girl ____________.", "WARM", "warmly", "bổ nghĩa cho welcomed"),
                    _wf(43, "My brother is a very ____________ person who shares everything.", "KINDNESS", "kind", "tính từ trước person"),
                    _wf(44, "We practise our ____________ by reading aloud.", "PRONOUNCE", "pronunciation", "danh từ sau our"),
                    _wf(45, "The science club organises outdoor ____________.", "ACTIVE", "activities", "các hoạt động, số nhiều"),
                    _wf(46, "There's a ____________ between these two words.", "DIFFER", "difference", "a difference between"),
                    _wf(47, "The coach gave a ____________ explanation of the rules.", "HELP", "helpful", "tính từ bổ nghĩa cho explanation"),
                    _wf(48, "I cycle ____________ near the school gate.", "SLOW", "slowly", "trạng từ chỉ cách thức"),
                    _wf(49, "Her greatest ____________ is reading detective stories.", "ENJOY", "enjoyment", "danh từ làm chủ ngữ"),
                    _wf(50, "The new student smiled at us ____________.", "SHY", "shyly", "trạng từ sau smiled at us"),
                ],
            },
            {
                "section_code": "F",
                "title_vi": "Chia động từ",
                "instruction_vi": "Chia động từ cho phù hợp với ngữ cảnh.",
                "game_type": "verb_form",
                "skill_tag": "Chia động từ",
                "questions": [
                    _vf(51, "My dad usually ____________ breakfast for us.", "make", "makes", "thói quen, ngôi thứ ba số ít"),
                    _vf(52, "Be quiet! The baby ____________.", "sleep", "is sleeping", "hành động lúc nói"),
                    _vf(53, "My classmates often ____________ books after lunch.", "exchange", "exchange", "chủ ngữ số nhiều"),
                    _vf(54, "How often does your team ____________ together?", "train", "train", "sau does"),
                    _vf(55, "I promised ____________ my sister with her homework.", "help", "to help", "promise + to V"),
                    _vf(56, "Would you like ____________ with us?", "come", "to come", "would like + to V"),
                    _vf(57, "The girls are busy ____________ the classroom now.", "decorate", "decorating", "be busy + V-ing"),
                    _vf(58, "My best friend never ____________ late.", "arrive", "arrives", "chủ ngữ số ít"),
                    _vf(59, "We must ____________ our library cards today.", "bring", "bring", "must + V"),
                    _vf(60, "I don't mind ____________ for the next bus.", "wait", "waiting", "mind + V-ing"),
                ],
            },
            {
                "section_code": "G",
                "title_vi": "Điền từ theo ngữ cảnh",
                "instruction_vi": "Chọn từ trong khung để hoàn thành đoạn văn. Mỗi từ dùng một lần. Có hai từ thừa.",
                "game_type": "cloze",
                "skill_tag": "Điền từ ngữ cảnh",
                "passage_title": "My first performance",
                "word_bank": ["pace", "line", "proud", "laugh", "carry", "landscape", "anxious", "shy", "seek", "breath", "spill", "eager"],
                "passage_text": (
                    "On the first day of term, I felt (61) ________ about speaking in front of my class. I wanted to join "
                    "the drama club, but I was too (62) ________ to put my name on the list. My friend Bao was (63) "
                    "________ to act and asked me to come along. I decided to (64) ________ advice from the club leader.\n\n"
                    "She suggested a small role. My first job was to (65) ________ a basket onto the stage. I had to walk "
                    "at a steady (66) ________ and smile at the audience. During the first rehearsal, I nearly dropped "
                    "the basket. I took a deep (67) ________ and tried again.\n\n"
                    "On opening night, I heard the audience (68) ________ at a joke. I remembered every (69) ________ of "
                    "my short speech. After the show, my parents told me they were (70) ________ of me. Next term, I "
                    "want a bigger part."
                ),
                "questions": [
                    _cloze(61, "On the first day of term, I felt (61) ________ about speaking in front of my class.", "anxious", "anxious about = lo về"),
                    _cloze(62, "I wanted to join the drama club, but I was too (62) ________ to put my name on the list.", "shy", "too shy to = quá rụt rè để"),
                    _cloze(63, "My friend Bao was (63) ________ to act and asked me to come along.", "eager", "eager to = háo hức"),
                    _cloze(64, "I decided to (64) ________ advice from the club leader.", "seek", "seek advice = xin lời khuyên"),
                    _cloze(65, "My first job was to (65) ________ a basket onto the stage.", "carry", "carry a basket = mang giỏ"),
                    _cloze(66, "I had to walk at a steady (66) ________ and smile at the audience.", "pace", "at a steady pace = với nhịp đều"),
                    _cloze(67, "I took a deep (67) ________ and tried again.", "breath", "take a deep breath = hít sâu"),
                    _cloze(68, "On opening night, I heard the audience (68) ________ at a joke.", "laugh", "hear someone laugh = nghe ai cười"),
                    _cloze(69, "I remembered every (69) ________ of my short speech.", "line", "line = lời thoại"),
                    _cloze(70, "After the show, my parents told me they were (70) ________ of me.", "proud", "proud of = tự hào về"),
                ],
            },
            {
                "section_code": "H",
                "title_vi": "Phát hiện và sửa lỗi",
                "instruction_vi": "Mỗi câu có một lỗi. Chọn phần sai rồi nhập phần sửa đúng.",
                "game_type": "error_fix",
                "skill_tag": "Phát hiện & Sửa lỗi",
                "questions": [
                    _err(71, "My sister walk to school with me.", "walk", "walks", "My sister walks to school with me.", "sister là số ít"),
                    _err(72, "Do your cousin like puzzles?", "Do", "Does", "Does your cousin like puzzles?", "your cousin là số ít"),
                    _err(73, "The children are play in the garden now.", "play", "playing", "The children are playing in the garden now.", "are + V-ing"),
                    _err(74, "We have music in Tuesdays.", "in", "on", "We have music on Tuesdays.", "on + thứ"),
                    _err(75, "She can plays the piano very well.", "plays", "play", "She can play the piano very well.", "can + V"),
                    _err(76, "They enjoy to read comics together.", "to read", "reading", "They enjoy reading comics together.", "enjoy + V-ing"),
                    _err(77, "I have two dictionary in my bag.", "dictionary", "dictionaries", "I have two dictionaries in my bag.", "two + số nhiều"),
                    _err(78, "He doesn't eats at school.", "eats", "eat", "He doesn't eat at school.", "doesn't + V"),
                    _err(79, "Our teacher speaks very clear.", "clear", "clearly", "Our teacher speaks very clearly.", "trạng từ bổ nghĩa cho speaks"),
                    _err(80, "My parents is at the school concert.", "is", "are", "My parents are at the school concert.", "parents là số nhiều"),
                ],
            },
            {
                "section_code": "I",
                "title_vi": "Sắp xếp câu",
                "instruction_vi": "Bấm chọn các cụm từ theo đúng thứ tự để hoàn thành câu.",
                "game_type": "reorder",
                "skill_tag": "Sắp xếp câu",
                "questions": [
                    _reord(81, ["reads", "My sister", "usually", "before bed", "."], "My sister usually reads before bed."),
                    _reord(82, ["How often", "you", "do", "the library", "visit", "?"], "How often do you visit the library?"),
                    _reord(83, ["are waiting", "We", "our teacher", "for", "."], "We are waiting for our teacher."),
                    _reord(84, ["your brother", "Does", "like", "playing chess", "?"], "Does your brother like playing chess?"),
                    _reord(85, ["to join", "I", "the art club", "would like", "."], "I would like to join the art club."),
                    _reord(86, ["three books", "There", "on my desk", "are", "."], "There are three books on my desk."),
                    _reord(87, ["Our coach", "never", "late", "arrives", "."], "Our coach never arrives late."),
                    _reord(88, ["the children", "doing", "are", "What", "?"], "What are the children doing?"),
                    _reord(89, ["Mai", "at solving", "puzzles", "is good", "."], "Mai is good at solving puzzles."),
                    _reord(90, ["don't", "your bag", "here", "Please", "leave", "."], "Please don't leave your bag here."),
                ],
            },
            {
                "section_code": "J",
                "title_vi": "Viết lại câu với từ gợi ý",
                "instruction_vi": "Viết lại câu sao cho nghĩa không đổi. Giữ nguyên dạng của từ in hoa trong ngoặc.",
                "game_type": "rewrite",
                "skill_tag": "Viết lại câu",
                "questions": [
                    _rew(91, "My favourite sport is swimming.", "BEST", "I like swimming best.", "like … best = thích nhất", ["I like swimming the best.", "Swimming is the sport I like best."]),
                    _rew(92, "Nam walks to school every morning.", "FOOT", "Nam goes to school on foot every morning.", "walk = go on foot"),
                    _rew(93, "There are four rooms in our flat.", "HAS", "Our flat has four rooms.", "chuyển there are sang have"),
                    _rew(94, "Let's play table tennis.", "ABOUT", "How about playing table tennis?", "How about + V-ing", ["What about playing table tennis?"]),
                    _rew(95, "I am able to ride a bike.", "CAN", "I can ride a bike.", "can + V"),
                    _rew(96, "That is her notebook.", "HERS", "That notebook is hers.", "Hers thay cho her notebook"),
                    _rew(97, "My brother is a good swimmer.", "WELL", "My brother swims well.", "good chuyển thành well", ["My brother can swim well."]),
                    _rew(98, "What is the price of this bag?", "COST", "How much does this bag cost?", "How much does … cost?"),
                    _rew(99, "I go to the library every Monday and Friday, and only on those days.", "TWICE", "I go to the library twice a week, on Monday and Friday.", "twice a week = hai lần mỗi tuần", ["I go to the library twice a week.", "I go to the library twice a week on Monday and Friday."]),
                    _rew(100, "The rain was heavy, so we stayed inside.", "BECAUSE", "We stayed inside because the rain was heavy.", "because dẫn mệnh đề nguyên nhân", ["Because the rain was heavy, we stayed inside."]),
                ],
            },
        ],
    }
