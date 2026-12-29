// Five selected questions per lesson: two vocabulary, two concepts, one application.
for (const week of V2_COURSE) {
  for (let day = 1; day <= 4; day++) {
    const block = week.questions.slice((day - 1) * 10, day * 10);
    TESTS.push({
      id: `short-w${week.week}-d${day}`, title: `Week ${week.week} Day ${day}: ${week.lessons[day - 1].title}`,
      subtitle: "5-question quick check", minutes: 8, feedback: true, short: true,
      week: week.week, day,
      description: "Two vocabulary items, two concept checks, and one application. Review explanations after each answer.",
      questions: [block[0], block[2], block[4], block[6], block[8]]
    });
  }
}
