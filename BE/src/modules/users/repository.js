import { AppError } from '../../shared/AppError.js';
import { tables } from '../../shared/baseRepository.js';
import { toDb, fromDb } from '../../helpers/values.js';

const DB = {
  ADMIN: toDb('admin'),
  ACTIVE: toDb('active'),
  READY: toDb('ready'),
  ARCHIVED: toDb('archived'),
  COMPLETED: toDb('completed'),
  PLANNED: toDb('planned'),
  CONFIRMED: toDb('confirmed'),
  QUIZ: toDb('quiz'),
  FLASHCARDS: toDb('flashcards'),
  EASY: toDb('easy'),
  GOOD: toDb('good'),
  HARD: toDb('hard'),
  AGAIN: toDb('again'),
};

const FLASHCARD_AVG_SQL = `SELECT AVG(CASE c.muc_do_ghi_nho WHEN '${DB.EASY}' THEN 100 WHEN '${DB.GOOD}' THEN 80 WHEN '${DB.HARD}' THEN 40 WHEN '${DB.AGAIN}' THEN 0 ELSE NULL END) FROM chi_tiet_lam_bai c WHERE c.ma_lan_lam_bai = a.ma_lan_lam_bai`;

export function createUserRepository(pool) {
  return {
    async get(id) {
      const [rows] = await tables.users.findById(pool, id, {
        columns: [
          'ma_nguoi_dung',
          'ho_ten',
          'email',
          'vai_tro',
          'trang_thai',
          'anh_dai_dien',
          "IF(anh_dai_dien IS NULL, NULL, 'uploaded') AS trang_thai_luu_anh",
          'ngay_tao',
        ],
      });
      return rows[0];
    },

    async updateName(id, name) {
      await tables.users.updateById(pool, id, { ho_ten: name });
      return this.get(id);
    },

    async getCredentials(id) {
      const [rows] = await tables.users.findById(pool, id, {
        columns: ['ma_nguoi_dung', 'mat_khau', 'trang_thai'],
      });
      return rows[0] || null;
    },

    async updatePassword(id, passwordHash) {
      await tables.users.updateById(pool, id, { mat_khau: passwordHash });
    },

    async replaceAvatar(id, key) {
      const db = await pool.getConnection();
      try {
        await db.beginTransaction();
        const [rows] = await tables.users.findById(db, id, {
          columns: ['anh_dai_dien', 'trang_thai'],
          forUpdate: true,
        });
        if (fromDb(rows[0]?.trang_thai) !== 'active') {
          throw new AppError(403, 'ACCOUNT_BLOCKED');
        }
        await tables.users.updateById(db, id, { anh_dai_dien: key });
        await db.commit();
        return rows[0].anh_dai_dien;
      } catch (e) {
        await db.rollback();
        throw e;
      } finally {
        db.release();
      }
    },

    async overview(id) {
      const [[summary]] = await pool.execute(
        `SELECT
          (SELECT COUNT(*) FROM mon_hoc WHERE ma_nguoi_dung = ?) AS total_courses,
          (SELECT COUNT(*) FROM tai_lieu d JOIN mon_hoc m USING(ma_mon_hoc) WHERE m.ma_nguoi_dung = ? AND d.ngay_xoa IS NULL AND d.trang_thai = '${DB.READY}') AS ready_documents,
          (SELECT COUNT(*) FROM hoi_thoai h JOIN mon_hoc m USING(ma_mon_hoc) WHERE m.ma_nguoi_dung = ?) AS total_conversations,
          (SELECT COUNT(*) FROM luot_hoi_dap q JOIN hoi_thoai h USING(ma_hoi_thoai) JOIN mon_hoc m USING(ma_mon_hoc) WHERE m.ma_nguoi_dung = ?) AS total_questions,
          (SELECT COUNT(*) FROM bai_on_tap b JOIN mon_hoc m USING(ma_mon_hoc) WHERE m.ma_nguoi_dung = ? AND b.trang_thai <> '${DB.ARCHIVED}') AS total_sets,
          (SELECT COUNT(*) FROM lan_lam_bai a WHERE a.ma_nguoi_dung = ? AND a.trang_thai = '${DB.COMPLETED}') AS so_lan_hoan_thanh,
          (SELECT ROUND(AVG(COALESCE(a.diem, (${FLASHCARD_AVG_SQL}))), 1) FROM lan_lam_bai a WHERE a.ma_nguoi_dung = ? AND a.trang_thai = '${DB.COMPLETED}') AS average_score,
          (SELECT COUNT(*) FROM buoi_hoc s JOIN ke_hoach_hoc p USING(ma_ke_hoach) WHERE p.ma_nguoi_dung = ? AND s.trang_thai = '${DB.COMPLETED}') AS completed_sessions,
          (SELECT COUNT(*) FROM buoi_hoc s JOIN ke_hoach_hoc p USING(ma_ke_hoach) WHERE p.ma_nguoi_dung = ? AND s.trang_thai IN ('${DB.PLANNED}', '${DB.CONFIRMED}')) AS planned_sessions`,
        [id, id, id, id, id, id, id, id, id],
      );

      const [courseStats] = await pool.execute(
        `SELECT
          m.ma_mon_hoc,
          m.ten_mon_hoc,
          (SELECT COUNT(*) FROM tai_lieu d WHERE d.ma_mon_hoc = m.ma_mon_hoc AND d.ngay_xoa IS NULL AND d.trang_thai = '${DB.READY}') AS documentCount,
          (SELECT COUNT(*) FROM luot_hoi_dap q JOIN hoi_thoai h USING(ma_hoi_thoai) WHERE h.ma_mon_hoc = m.ma_mon_hoc) AS questionCount,
          (SELECT COUNT(*) FROM bai_on_tap b WHERE b.ma_mon_hoc = m.ma_mon_hoc AND b.trang_thai <> '${DB.ARCHIVED}') AS setCount,
          (SELECT COUNT(*) FROM lan_lam_bai a JOIN bai_on_tap b USING(ma_bai_on_tap) WHERE b.ma_mon_hoc = m.ma_mon_hoc AND a.ma_nguoi_dung = ? AND a.trang_thai = '${DB.COMPLETED}') AS attemptCount,
          (SELECT ROUND(AVG(COALESCE(a.diem, (${FLASHCARD_AVG_SQL}))), 1) FROM lan_lam_bai a JOIN bai_on_tap b USING(ma_bai_on_tap) WHERE b.ma_mon_hoc = m.ma_mon_hoc AND a.ma_nguoi_dung = ? AND a.trang_thai = '${DB.COMPLETED}') AS averageScore
        FROM mon_hoc m
        WHERE m.ma_nguoi_dung = ?
        ORDER BY m.ngay_tao DESC`,
        [id, id, id],
      );

      const [setProgress] = await pool.execute(
        `SELECT
          b.ma_bai_on_tap,
          b.ma_mon_hoc,
          m.ten_mon_hoc,
          b.ten_bai_on_tap,
          CASE b.loai_bai WHEN '${DB.QUIZ}' THEN 'quiz' ELSE 'flashcards' END AS loai_bai,
          (SELECT COUNT(*) FROM cau_hoi_on_tap q WHERE q.ma_bai_on_tap = b.ma_bai_on_tap) AS so_cau_hoi,
          (SELECT COUNT(*) FROM lan_lam_bai a WHERE a.ma_bai_on_tap = b.ma_bai_on_tap AND a.ma_nguoi_dung = ? AND a.trang_thai = '${DB.COMPLETED}') AS so_lan_hoan_thanh,
          (SELECT ROUND(COALESCE(a.diem, (${FLASHCARD_AVG_SQL})), 1) FROM lan_lam_bai a WHERE a.ma_bai_on_tap = b.ma_bai_on_tap AND a.ma_nguoi_dung = ? AND a.trang_thai = '${DB.COMPLETED}' ORDER BY a.bat_dau_luc ASC LIMIT 1) AS diem_lan_dau,
          (SELECT ROUND(COALESCE(a.diem, (${FLASHCARD_AVG_SQL})), 1) FROM lan_lam_bai a WHERE a.ma_bai_on_tap = b.ma_bai_on_tap AND a.ma_nguoi_dung = ? AND a.trang_thai = '${DB.COMPLETED}' ORDER BY a.bat_dau_luc DESC LIMIT 1) AS diem_gan_nhat,
          (SELECT MAX(a.hoan_thanh_luc) FROM lan_lam_bai a WHERE a.ma_bai_on_tap = b.ma_bai_on_tap AND a.ma_nguoi_dung = ? AND a.trang_thai = '${DB.COMPLETED}') AS lastPracticedAt
        FROM bai_on_tap b
        JOIN mon_hoc m USING(ma_mon_hoc)
        WHERE m.ma_nguoi_dung = ? AND b.trang_thai <> '${DB.ARCHIVED}'
        ORDER BY lastPracticedAt DESC, b.ngay_tao DESC
        LIMIT 20`,
        [id, id, id, id, id],
      );

      const [attemptTrend] = await pool.execute(
        `SELECT
          a.ma_lan_lam_bai,
          a.ma_bai_on_tap,
          b.ten_bai_on_tap,
          m.ten_mon_hoc,
          CASE b.loai_bai WHEN '${DB.QUIZ}' THEN 'quiz' ELSE 'flashcards' END AS loai_bai,
          ROUND(COALESCE(a.diem, (${FLASHCARD_AVG_SQL})), 1) AS diem,
          a.hoan_thanh_luc
        FROM lan_lam_bai a
        JOIN bai_on_tap b USING(ma_bai_on_tap)
        JOIN mon_hoc m USING(ma_mon_hoc)
        WHERE a.ma_nguoi_dung = ? AND a.trang_thai = '${DB.COMPLETED}'
        ORDER BY a.hoan_thanh_luc DESC
        LIMIT 12`,
        [id],
      );

      const [quizDetails] = await pool.execute(
        `SELECT
          b.ma_bai_on_tap,
          b.ma_mon_hoc,
          m.ten_mon_hoc,
          b.ten_bai_on_tap,
          b.cau_hinh_tao,
          q.ma_cau_hoi,
          q.noi_dung_cau_hoi,
          COUNT(c.ma_cau_hoi) AS totalAnswers,
          SUM(CASE WHEN c.tra_loi_dung = 1 THEN 1 ELSE 0 END) AS correctAnswers,
          SUM(CASE WHEN c.tra_loi_dung = 0 OR c.tra_loi_dung IS NULL THEN 1 ELSE 0 END) AS wrongAnswers
        FROM lan_lam_bai a
        JOIN bai_on_tap b USING(ma_bai_on_tap)
        JOIN mon_hoc m USING(ma_mon_hoc)
        JOIN chi_tiet_lam_bai c USING(ma_lan_lam_bai)
        JOIN cau_hoi_on_tap q ON q.ma_cau_hoi = c.ma_cau_hoi AND q.ma_bai_on_tap = b.ma_bai_on_tap
        WHERE a.ma_nguoi_dung = ?
          AND a.trang_thai = '${DB.COMPLETED}'
          AND b.loai_bai = '${DB.QUIZ}'
        GROUP BY b.ma_bai_on_tap, b.ma_mon_hoc, m.ten_mon_hoc, b.ten_bai_on_tap, b.cau_hinh_tao, q.ma_cau_hoi, q.noi_dung_cau_hoi`,
        [id],
      );

      const topicMap = new Map();
      const weakQuestions = [];
      const strongQuestions = [];

      for (const row of quizDetails) {
        let parsed;
        try {
          parsed =
            typeof row.cau_hinh_tao === 'string'
              ? JSON.parse(row.cau_hinh_tao)
              : row.cau_hinh_tao || {};
        } catch {
          parsed = {};
        }
        const rawTopic =
          (Array.isArray(parsed.topics) && parsed.topics.length
            ? parsed.topics.join('; ')
            : null) ||
          parsed.topic ||
          row.ten_bai_on_tap;
        const cleanTopic = String(rawTopic)
          .replace(/^[^:]{3,22}:\s*/u, (prefix) => (/\d/.test(prefix) ? prefix : ''))
          .trim();
        const key = `${row.ma_mon_hoc}:${cleanTopic.toLowerCase()}`;
        const total = Number(row.totalAnswers || 0);
        const correct = Number(row.correctAnswers || 0);
        const wrong = Number(row.wrongAnswers || 0);

        if (!topicMap.has(key)) {
          topicMap.set(key, {
            key,
            topic: cleanTopic,
            ma_mon_hoc: String(row.ma_mon_hoc),
            ten_mon_hoc: row.ten_mon_hoc,
            ma_bai_on_tap: String(row.ma_bai_on_tap),
            totalAnswers: 0,
            correctAnswers: 0,
            wrongAnswers: 0,
            questionCount: 0,
            missedPrompts: [],
          });
        }
        const entry = topicMap.get(key);
        entry.totalAnswers += total;
        entry.correctAnswers += correct;
        entry.wrongAnswers += wrong;
        entry.questionCount += 1;
        if (wrong > 0 && entry.missedPrompts.length < 4) {
          entry.missedPrompts.push({
            ma_cau_hoi: String(row.ma_cau_hoi),
            noi_dung_cau_hoi: row.noi_dung_cau_hoi.replace(/\s+/g, ' ').trim(),
            wrongCount: wrong,
            totalCount: total,
          });
        }
        if (wrong > 0) {
          weakQuestions.push({
            ma_bai_on_tap: String(row.ma_bai_on_tap),
            ma_mon_hoc: String(row.ma_mon_hoc),
            ten_mon_hoc: row.ten_mon_hoc,
            topic: cleanTopic,
            noi_dung_cau_hoi: row.noi_dung_cau_hoi.replace(/\s+/g, ' ').trim(),
            wrongCount: wrong,
            totalCount: total,
          });
        } else if (correct > 0) {
          strongQuestions.push({
            ma_bai_on_tap: String(row.ma_bai_on_tap),
            ma_mon_hoc: String(row.ma_mon_hoc),
            ten_mon_hoc: row.ten_mon_hoc,
            topic: cleanTopic,
            noi_dung_cau_hoi: row.noi_dung_cau_hoi.replace(/\s+/g, ' ').trim(),
            correctCount: correct,
          });
        }
      }

      const quizTopics = [...topicMap.values()]
        .map((t) => {
          const accuracy =
            t.totalAnswers > 0 ? Number(((100 * t.correctAnswers) / t.totalAnswers).toFixed(1)) : 0;
          const level = accuracy >= 75 ? 'strong' : accuracy >= 50 ? 'moderate' : 'weak';
          return { ...t, accuracy, level };
        })
        .sort((a, b) => a.accuracy - b.accuracy || b.totalAnswers - a.totalAnswers);

      weakQuestions.sort((a, b) => b.wrongCount - a.wrongCount);

      const [dailyQa] = await pool.execute(
        `SELECT DATE_FORMAT(DATE_ADD(q.thoi_diem_hoi, INTERVAL 7 HOUR), '%Y-%m-%d') AS day, COUNT(*) AS n
         FROM luot_hoi_dap q
         JOIN hoi_thoai h USING(ma_hoi_thoai)
         JOIN mon_hoc m USING(ma_mon_hoc)
         WHERE m.ma_nguoi_dung = ? AND q.thoi_diem_hoi >= DATE_SUB(UTC_TIMESTAMP(), INTERVAL 95 DAY)
         GROUP BY day`,
        [id],
      );
      const [dailyAttempts] = await pool.execute(
        `SELECT
           DATE_FORMAT(DATE_ADD(COALESCE(a.hoan_thanh_luc, a.bat_dau_luc), INTERVAL 7 HOUR), '%Y-%m-%d') AS day,
           SUM(CASE WHEN b.loai_bai = '${DB.QUIZ}' THEN 1 ELSE 0 END) AS quizzes,
           SUM(CASE WHEN b.loai_bai = '${DB.FLASHCARDS}' THEN 1 ELSE 0 END) AS flashcards
         FROM lan_lam_bai a
         JOIN bai_on_tap b USING(ma_bai_on_tap)
         WHERE a.ma_nguoi_dung = ? AND a.trang_thai = '${DB.COMPLETED}' AND COALESCE(a.hoan_thanh_luc, a.bat_dau_luc) >= DATE_SUB(UTC_TIMESTAMP(), INTERVAL 95 DAY)
         GROUP BY day`,
        [id],
      );
      const [dailyDocs] = await pool.execute(
        `SELECT DATE_FORMAT(DATE_ADD(d.ngay_tai_len, INTERVAL 7 HOUR), '%Y-%m-%d') AS day, COUNT(*) AS n
         FROM tai_lieu d
         JOIN mon_hoc m USING(ma_mon_hoc)
         WHERE m.ma_nguoi_dung = ? AND d.ngay_xoa IS NULL AND d.ngay_tai_len >= DATE_SUB(UTC_TIMESTAMP(), INTERVAL 95 DAY)
         GROUP BY day`,
        [id],
      );
      const [dailySessions] = await pool.execute(
        `SELECT DATE_FORMAT(DATE_ADD(s.bat_dau_luc, INTERVAL 7 HOUR), '%Y-%m-%d') AS day, COUNT(*) AS n
         FROM buoi_hoc s
         JOIN ke_hoach_hoc p USING(ma_ke_hoach)
         WHERE p.ma_nguoi_dung = ? AND s.trang_thai = '${DB.COMPLETED}' AND s.bat_dau_luc >= DATE_SUB(UTC_TIMESTAMP(), INTERVAL 95 DAY)
         GROUP BY day`,
        [id],
      );

      const dayMap = new Map();
      const ensureDay = (d) => {
        if (!dayMap.has(d)) {
          dayMap.set(d, {
            day: d,
            questions: 0,
            quizzes: 0,
            flashcards: 0,
            documents: 0,
            sessions: 0,
          });
        }
        return dayMap.get(d);
      };
      for (const r of dailyQa) {
        const entry = ensureDay(r.day);
        entry.questions += Number(r.n || 0);
      }
      for (const r of dailyAttempts) {
        const entry = ensureDay(r.day);
        entry.quizzes += Number(r.quizzes || 0);
        entry.flashcards += Number(r.flashcards || 0);
      }
      for (const r of dailyDocs) {
        const entry = ensureDay(r.day);
        entry.documents += Number(r.n || 0);
      }
      for (const r of dailySessions) {
        const key =
          typeof r.day === 'string'
            ? r.day.slice(0, 10)
            : new Date(r.day).toISOString().slice(0, 10);
        const entry = ensureDay(key);
        entry.sessions += Number(r.n || 0);
      }

      const nowVn = new Date(Date.now() + 7 * 3600 * 1000);
      const todayStr = nowVn.toISOString().slice(0, 10);
      const days90 = [];
      let activeDays = 0;
      let longestStreak = 0;
      let runningStreak = 0;
      const totals90 = { questions: 0, quizzes: 0, flashcards: 0, documents: 0 };

      for (let offset = 89; offset >= 0; offset--) {
        const d = new Date(nowVn.getTime() - offset * 86400 * 1000).toISOString().slice(0, 10);
        const item = dayMap.get(d) || {
          day: d,
          questions: 0,
          quizzes: 0,
          flashcards: 0,
          documents: 0,
          sessions: 0,
        };
        const totalActions =
          item.questions + item.quizzes + item.flashcards + item.documents + item.sessions;
        if (totalActions > 0) {
          activeDays++;
          runningStreak++;
          if (runningStreak > longestStreak) longestStreak = runningStreak;
        } else {
          runningStreak = 0;
        }
        totals90.questions += item.questions;
        totals90.quizzes += item.quizzes;
        totals90.flashcards += item.flashcards;
        totals90.documents += item.documents;
        days90.push({ ...item, totalActions });
      }

      const activityWeights = [
        ['qa', totals90.questions],
        ['quiz', totals90.quizzes * 3],
        ['flashcard', totals90.flashcards * 3],
        ['document', totals90.documents * 2],
      ].sort((a, b) => b[1] - a[1]);
      const mainActivity = activityWeights[0]?.[1] > 0 ? activityWeights[0][0] : 'none';

      return {
        summary: {
          totalCourses: Number(summary.total_courses || 0),
          readyDocuments: Number(summary.ready_documents || 0),
          totalConversations: Number(summary.total_conversations || 0),
          totalQuestions: Number(summary.total_questions || 0),
          totalSets: Number(summary.total_sets || 0),
          so_lan_hoan_thanh: Number(summary.so_lan_hoan_thanh || 0),
          averageScore: summary.average_score == null ? null : Number(summary.average_score),
          completedSessions: Number(summary.completed_sessions || 0),
          plannedSessions: Number(summary.planned_sessions || 0),
        },
        courses: courseStats.map((c) => ({
          ma_mon_hoc: String(c.ma_mon_hoc),
          ten_mon_hoc: c.ten_mon_hoc,
          documentCount: Number(c.documentCount || 0),
          questionCount: Number(c.questionCount || 0),
          setCount: Number(c.setCount || 0),
          attemptCount: Number(c.attemptCount || 0),
          averageScore: c.averageScore == null ? null : Number(c.averageScore),
        })),
        sets: setProgress.map((s) => {
          const so_lan_hoan_thanh = Number(s.so_lan_hoan_thanh || 0);
          const diem_lan_dau = s.diem_lan_dau == null ? null : Number(s.diem_lan_dau);
          const diem_gan_nhat = s.diem_gan_nhat == null ? null : Number(s.diem_gan_nhat);
          const scoreDelta =
            so_lan_hoan_thanh >= 2 && diem_lan_dau != null && diem_gan_nhat != null
              ? Number((diem_gan_nhat - diem_lan_dau).toFixed(1))
              : null;
          return {
            ma_bai_on_tap: String(s.ma_bai_on_tap),
            ma_mon_hoc: String(s.ma_mon_hoc),
            ten_mon_hoc: s.ten_mon_hoc,
            ten_bai_on_tap: s.ten_bai_on_tap,
            loai_bai: s.loai_bai,
            so_cau_hoi: Number(s.so_cau_hoi || 0),
            so_lan_hoan_thanh,
            diem_lan_dau,
            diem_gan_nhat,
            scoreDelta,
            lastPracticedAt: s.lastPracticedAt,
          };
        }),
        attemptTrend: attemptTrend.reverse().map((a, index) => ({
          ma_lan_lam_bai: String(a.ma_lan_lam_bai),
          ma_bai_on_tap: String(a.ma_bai_on_tap),
          order: index + 1,
          ten_bai_on_tap: a.ten_bai_on_tap,
          ten_mon_hoc: a.ten_mon_hoc,
          loai_bai: a.loai_bai,
          diem: a.diem == null ? 0 : Number(a.diem),
          hoan_thanh_luc: a.hoan_thanh_luc,
        })),
        quizTopics,
        weakQuestions: weakQuestions.slice(0, 8),
        strongQuestions: strongQuestions.slice(0, 6),
        heatmap90: {
          today: todayStr,
          days: days90,
          stats: {
            activeDays,
            totalDays: 90,
            longestStreak,
            currentStreak: runningStreak,
            mainActivity,
          },
        },
      };
    },
  };
}

export { createUserRepository as userRepository };
