const username = "amanv1415";
const currentYear = new Date().getUTCFullYear();

const profileQuery = `
  query PortfolioLeetCode(
    $username: String!
    $year: Int!
    $limit: Int!
  ) {
    allQuestionsCount {
      difficulty
      count
    }

    matchedUser(username: $username) {
      username

      profile {
        ranking
      }

      submitStats: submitStatsGlobal {
        acSubmissionNum {
          difficulty
          count
        }

        totalSubmissionNum {
          difficulty
          count
          submissions
        }
      }

      userCalendar(year: $year) {
        activeYears
        streak
        submissionCalendar
      }

      badges {
        id
        displayName
        icon
        creationDate
      }
    }

    recentAcSubmissionList(username: $username, limit: $limit) {
      title
      titleSlug
      timestamp
    }

    userContestRanking(username: $username) {
      rating
      globalRanking
      topPercentage
    }
  }
`;

const calendarQuery = `
  query UserCalendar($username: String!, $year: Int!) {
    matchedUser(username: $username) {
      userCalendar(year: $year) {
        submissionCalendar
      }
    }
  }
`;

async function graphQL(query, variables) {
  const response = await fetch("https://leetcode.com/graphql", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Referer: "https://leetcode.com/",
    },
    body: JSON.stringify({ query, variables }),
  });

  const result = await response.json();

  if (!response.ok || result.errors) {
    throw new Error("LeetCode did not return profile data.");
  }

  return result.data;
}

function findDifficulty(items, difficulty) {
  return items.find((item) => item.difficulty === difficulty) || {};
}

function longestStreak(calendarStrings) {
  const activeDays = new Set();

  for (const calendarString of calendarStrings) {
    let calendar;
    try {
      calendar = typeof calendarString === "string"
        ? JSON.parse(calendarString || "{}")
        : calendarString || {};
    } catch {
      calendar = {};
    }

    for (const timestamp of Object.keys(calendar)) {
      activeDays.add(Math.floor(Number(timestamp) / 86400));
    }
  }

  const sortedDays = [...activeDays].sort((a, b) => a - b);

  let maximum = 0;
  let current = 0;
  let previousDay = null;

  for (const day of sortedDays) {
    current = previousDay !== null && day === previousDay + 1 ? current + 1 : 1;
    maximum = Math.max(maximum, current);
    previousDay = day;
  }

  return maximum;
}

async function getLeetCodeStats() {
  const data = await graphQL(profileQuery, {
    username,
    year: currentYear,
    limit: 5,
  });

  const user = data.matchedUser;

  if (!user) {
    throw new Error("LeetCode user was not found.");
  }

  const calendar = user.userCalendar || {};
  const activeYears = Array.isArray(calendar.activeYears) && calendar.activeYears.length
    ? calendar.activeYears
    : [currentYear];

  const calendarResults = await Promise.allSettled(
    activeYears.map(async (year) => {
      if (year === currentYear) {
        return calendar.submissionCalendar || "{}";
      }

      const yearData = await graphQL(calendarQuery, { username, year });
      return yearData.matchedUser?.userCalendar?.submissionCalendar || "{}";
    })
  );

  const calendars = calendarResults
    .filter((result) => result.status === "fulfilled")
    .map((result) => result.value);

  const submitStats = user.submitStats || {};
  const accepted = Array.isArray(submitStats.acSubmissionNum)
    ? submitStats.acSubmissionNum
    : [];
  const submissions = Array.isArray(submitStats.totalSubmissionNum)
    ? submitStats.totalSubmissionNum
    : [];
  const allSubmissions = findDifficulty(submissions, "All");

  return {
    username: user.username,
    profileRank: user.profile?.ranking || 0,
    totalSubmissions: allSubmissions.submissions || 0,
    solved: {
      all: findDifficulty(accepted, "All").count || 0,
      easy: findDifficulty(accepted, "Easy").count || 0,
      medium: findDifficulty(accepted, "Medium").count || 0,
      hard: findDifficulty(accepted, "Hard").count || 0,
    },
    totals: {
      easy: findDifficulty(data.allQuestionsCount, "Easy").count || 0,
      medium: findDifficulty(data.allQuestionsCount, "Medium").count || 0,
      hard: findDifficulty(data.allQuestionsCount, "Hard").count || 0,
    },
    currentStreak: calendar.streak || 0,
    maxStreak: longestStreak(calendars),
    badges: (Array.isArray(user.badges) ? user.badges : []).slice(0, 6).map((badge) => ({
      name: badge.displayName,
      icon: badge.icon,
      createdAt: badge.creationDate,
    })),
    recentSolved: (Array.isArray(data.recentAcSubmissionList) ? data.recentAcSubmissionList : []).map((problem) => ({
      title: problem.title,
      titleSlug: problem.titleSlug,
      timestamp: problem.timestamp,
    })),
    contest: data.userContestRanking
      ? {
          rating: Math.round(data.userContestRanking.rating),
          rank: data.userContestRanking.globalRanking,
          topPercentage: data.userContestRanking.topPercentage,
        }
      : null,
  };
}

module.exports = async function handler(req, res) {
  if (req.method !== "GET") {
    res.setHeader("Allow", "GET");
    res.status(405).json({ error: "Method Not Allowed" });
    return;
  }

  try {
    const stats = await getLeetCodeStats();
    res.setHeader("Cache-Control", "no-store");
    res.status(200).json(stats);
  } catch (error) {
    console.error("LeetCode API error:", error);
    res.status(502).json({
      error: "Unable to load LeetCode statistics right now.",
    });
  }
};
