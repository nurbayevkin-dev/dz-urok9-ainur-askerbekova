(() => {
  "use strict";

  const STORAGE_KEY = "semya-spisok-items-v1";
  const FAMILY_STORAGE_KEY = "semya-spisok-family-v1";
  const VIEW_STORAGE_KEY = "semya-spisok-view-v1";
  const typeNames = { film: "Фильм", book: "Книга", game: "Настольная игра" };
  const typeGroupNames = { film: "Фильмы", book: "Книги", game: "Игры" };
  const labels = { film: "Просмотрено", book: "Прочитано", game: "Играли" };
  const lists = { film: document.querySelector("#films"), book: document.querySelector("#books"), game: document.querySelector("#games") };
  const counts = { film: document.querySelector("#film-count"), book: document.querySelector("#book-count"), game: document.querySelector("#game-count") };
  const togetherLists = { film: document.querySelector("#together-films"), book: document.querySelector("#together-books"), game: document.querySelector("#together-games") };
  const togetherList = document.querySelector("#together-list");
  const form = document.querySelector("#add-form");
  const titleInput = document.querySelector("#title");
  const typeInput = document.querySelector("#type");
  const hint = document.querySelector("#title-hint");
  const emptyState = document.querySelector("#empty-state");
  const searchInput = document.querySelector("#search");
  const onlyUnmarkedInput = document.querySelector("#only-unmarked");
  const sortOrderInput = document.querySelector("#sort-order");
  const pickTodayButton = document.querySelector("#pick-today");
  const recommendationResult = document.querySelector("#recommendation-result");
  const familyForm = document.querySelector("#family-form");
  const familyNameInput = document.querySelector("#family-name");
  const familyHint = document.querySelector("#family-hint");
  const familyMembersList = document.querySelector("#family-members");
  const currentMemberSelect = document.querySelector("#current-member");
  function loadFamily() {
    try {
      const value = JSON.parse(localStorage.getItem(FAMILY_STORAGE_KEY) || "{}");
      const members = Array.isArray(value.members) ? value.members.filter((name) => typeof name === "string" && name.trim()) : [];
      return { members, selected: members.includes(value.selected) ? value.selected : (members[0] || "") };
    } catch {
      return { members: [], selected: "" };
    }
  }
  const family = loadFamily();
  let familyMembers = family.members;
  let selectedMember = family.selected;

  function saveFamily() {
    try {
      localStorage.setItem(FAMILY_STORAGE_KEY, JSON.stringify({ members: familyMembers, selected: selectedMember }));
    } catch {
      familyHint.textContent = "Не удалось сохранить участников в браузере.";
    }
  }

  currentMemberSelect.addEventListener("change", () => {
    selectedMember = currentMemberSelect.value;
    saveFamily();
    clearRecommendation();
    render();
  });

  function renderFamilyMembers() {
    familyMembersList.replaceChildren();
    currentMemberSelect.replaceChildren();
    if (familyMembers.length === 0) {
      const option = document.createElement("option");
      option.value = "";
      option.textContent = "Сначала добавьте участника";
      currentMemberSelect.append(option);
      currentMemberSelect.disabled = true;
    } else {
      currentMemberSelect.disabled = false;
      for (const name of familyMembers) {
        const option = document.createElement("option");
        option.value = name;
        option.textContent = name;
        option.selected = name === selectedMember;
        currentMemberSelect.append(option);
      }
    }
    for (const [index, name] of familyMembers.entries()) {
      const row = document.createElement("li");
      row.className = "family-member";
      const memberName = document.createElement("span");
      memberName.textContent = name;
      const remove = document.createElement("button");
      remove.type = "button";
      remove.className = "member-delete-button";
      remove.textContent = "Удалить";
      remove.setAttribute("aria-label", `Удалить участника «${name}»`);
      remove.addEventListener("click", () => {
        if (!window.confirm(`Удалить участника «${name}»?`)) return;
        familyMembers.splice(index, 1);
        if (selectedMember === name) selectedMember = familyMembers[0] || "";
        saveFamily();
        renderFamilyMembers();
      });
      row.append(memberName, remove);
      familyMembersList.append(row);
    }
  }

  familyForm.addEventListener("submit", (event) => {
    event.preventDefault();
    const name = familyNameInput.value.trim();
    if (!name) {
      familyHint.textContent = "Введите имя участника.";
      familyNameInput.setAttribute("aria-invalid", "true");
      familyNameInput.focus();
      return;
    }
    if (familyMembers.some((member) => member.toLocaleLowerCase("ru") === name.toLocaleLowerCase("ru"))) {
      familyHint.textContent = "Такой участник уже есть.";
      familyNameInput.setAttribute("aria-invalid", "true");
      familyNameInput.focus();
      return;
    }
    familyMembers.push(name);
    if (familyMembers.length === 1) {
      migrateLegacyCompletions();
      migrateLegacyRatings();
    }
    if (!selectedMember) selectedMember = name;
    saveFamily();
    familyHint.textContent = "";
    familyNameInput.removeAttribute("aria-invalid");
    familyForm.reset();
    renderFamilyMembers();
    render();
    familyNameInput.focus();
  });

  familyNameInput.addEventListener("input", () => {
    if (familyNameInput.value.trim()) {
      familyHint.textContent = "";
      familyNameInput.removeAttribute("aria-invalid");
    }
  });

  function migrateLegacyCompletions() {
    if (!familyMembers.length) return;
    let changed = false;
    for (const item of items) {
      if (!item.completedByMember) {
        const completedByMember = {};
        if (Array.isArray(item.completedMembers)) {
          for (const name of item.completedMembers) completedByMember[name] = true;
        } else if (item.legacyCompleted) {
          completedByMember[familyMembers[0]] = true;
        }
        item.completedByMember = completedByMember;
        delete item.completedMembers;
        delete item.legacyCompleted;
        changed = true;
      }
    }
    if (changed) saveItems();
  }

  function migrateLegacyRatings() {
    if (!familyMembers.length) return;
    let changed = false;
    for (const item of items) {
      if (item.ratingByMember) continue;
      item.ratingByMember = item.rating === null ? {} : { [familyMembers[0]]: item.rating };
      delete item.rating;
      changed = true;
    }
    if (changed) saveItems();
  }

  function loadItems() {
    try {
      const value = JSON.parse(localStorage.getItem(STORAGE_KEY) || "[]");
      if (!Array.isArray(value)) return [];
      return value.filter((item) => item && typeof item.id === "string" && typeof item.title === "string" && typeNames[item.type])
        .map((item) => {
          const completed = item.completed === true || item.status === "done";
          return {
            id: item.id,
            title: item.title,
            type: item.type,
            completedByMember: item.completedByMember && typeof item.completedByMember === "object" && !Array.isArray(item.completedByMember)
              ? Object.fromEntries(Object.entries(item.completedByMember).filter(([name, checked]) => typeof name === "string" && checked === true))
              : null,
            completedMembers: Array.isArray(item.completedMembers) ? item.completedMembers.filter((name) => typeof name === "string") : null,
            legacyCompleted: !item.completedByMember && !Array.isArray(item.completedMembers) && completed,
            ratingByMember: item.ratingByMember && typeof item.ratingByMember === "object" && !Array.isArray(item.ratingByMember)
              ? Object.fromEntries(Object.entries(item.ratingByMember).filter(([name, rating]) => typeof name === "string" && Number.isInteger(rating) && rating >= 1 && rating <= 5))
              : null,
            rating: Number.isInteger(item.rating) && item.rating >= 1 && item.rating <= 5 ? item.rating : null
          };
        });
    } catch {
      return [];
    }
  }

  let items = loadItems();
  let searchQuery = "";
  const viewSettings = loadViewSettings();
  let onlyUnmarked = viewSettings.onlyUnmarked;
  let sortOrder = viewSettings.sortOrder;
  let lastRecommendationId = "";

  function loadViewSettings() {
    try {
      const value = JSON.parse(localStorage.getItem(VIEW_STORAGE_KEY) || "{}");
      return {
        onlyUnmarked: value.onlyUnmarked === true,
        sortOrder: ["newest", "title", "rating"].includes(value.sortOrder) ? value.sortOrder : "newest"
      };
    } catch {
      return { onlyUnmarked: false, sortOrder: "newest" };
    }
  }

  function saveViewSettings() {
    try {
      localStorage.setItem(VIEW_STORAGE_KEY, JSON.stringify({ onlyUnmarked, sortOrder }));
    } catch {
      hint.textContent = "Не удалось сохранить настройки вида.";
    }
  }

  migrateLegacyCompletions();
  migrateLegacyRatings();
  onlyUnmarkedInput.checked = onlyUnmarked;
  sortOrderInput.value = sortOrder;

  function saveItems() {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(items));
    } catch {
      hint.textContent = "Не удалось сохранить список в браузере.";
    }
  }

  function getFamilyAverageRating(item) {
    const ratings = familyMembers
      .map((member) => item.ratingByMember?.[member])
      .filter((rating) => Number.isInteger(rating) && rating >= 1 && rating <= 5);
    if (ratings.length === 0) return null;
    return ratings.reduce((total, rating) => total + rating, 0) / ratings.length;
  }

  function formatFamilyAverageRating(rating) {
    return Number.isInteger(rating) ? String(rating) : rating.toFixed(1).replace(".", ",");
  }

  function clearRecommendation() {
    lastRecommendationId = "";
    recommendationResult.replaceChildren();
    recommendationResult.hidden = true;
  }

  function showRecommendationMessage(message) {
    recommendationResult.replaceChildren();
    const text = document.createElement("p");
    text.className = "recommendation-message";
    text.textContent = message;
    recommendationResult.append(text);
    recommendationResult.hidden = false;
  }

  function pickRecommendation(another = false) {
    if (!selectedMember) {
      showRecommendationMessage("Сначала выберите участника.");
      return;
    }
    const candidates = items.filter((item) => item.completedByMember?.[selectedMember] !== true);
    if (candidates.length === 0) {
      showRecommendationMessage("Всё уже посмотрели!");
      return;
    }
    const alternatives = another && candidates.length > 1
      ? candidates.filter((item) => item.id !== lastRecommendationId)
      : candidates;
    const item = alternatives[Math.floor(Math.random() * alternatives.length)];
    lastRecommendationId = item.id;
    recommendationResult.replaceChildren();

    const type = document.createElement("p");
    type.className = "recommendation-type";
    type.textContent = typeGroupNames[item.type];
    const title = document.createElement("p");
    title.className = "recommendation-title";
    title.textContent = item.title;
    const anotherButton = document.createElement("button");
    anotherButton.type = "button";
    anotherButton.className = "recommendation-button";
    anotherButton.textContent = "Ещё вариант";
    anotherButton.addEventListener("click", () => pickRecommendation(true));
    recommendationResult.append(type, title, anotherButton);
    recommendationResult.hidden = false;
  }

  function render() {
    for (const list of Object.values(lists)) list.replaceChildren();
    for (const list of Object.values(togetherLists)) list.replaceChildren();
    const grouped = { film: [], book: [], game: [] };
    const togetherGrouped = { film: [], book: [], game: [] };
    for (const item of items) {
      const isCompletedByCurrentMember = selectedMember !== "" && item.completedByMember?.[selectedMember] === true;
      if (item.title.toLocaleLowerCase("ru").includes(searchQuery) && (!onlyUnmarked || !isCompletedByCurrentMember)) {
        grouped[item.type].push(item);
      }
      if (familyMembers.length > 0 && familyMembers.some((member) => item.completedByMember?.[member] !== true)) {
        togetherGrouped[item.type].push(item);
      }
    }
    for (const type of Object.keys(grouped)) {
      grouped[type].sort((first, second) => {
        if (sortOrder === "title") return first.title.localeCompare(second.title, "ru", { sensitivity: "base" });
        if (sortOrder === "rating") {
          const firstRating = selectedMember ? first.ratingByMember?.[selectedMember] : null;
          const secondRating = selectedMember ? second.ratingByMember?.[selectedMember] : null;
          if (firstRating === null || firstRating === undefined) return secondRating === null || secondRating === undefined ? 0 : 1;
          if (secondRating === null || secondRating === undefined) return -1;
          return secondRating - firstRating;
        }
        return 0;
      });
    }
    for (const type of Object.keys(grouped)) counts[type].textContent = String(grouped[type].length);
    emptyState.hidden = items.length > 0;

    const hasTogetherItems = Object.values(togetherGrouped).some((group) => group.length > 0);
    togetherList.hidden = !hasTogetherItems;
    for (const type of Object.keys(togetherGrouped)) {
      for (const item of togetherGrouped[type]) {
        const row = document.createElement("li");
        const card = document.createElement("article");
        card.className = "item-card together-item";
        const title = document.createElement("p");
        title.className = "item-title";
        title.textContent = item.title;
        card.append(title);
        row.append(card);
        togetherLists[type].append(row);
      }
    }

    for (const type of Object.keys(grouped)) {
      for (const item of grouped[type]) {
        const row = document.createElement("li");
        const card = document.createElement("article");
        card.className = "item-card";
        const title = document.createElement("h4");
        title.className = "item-title";
        title.textContent = item.title;
        const top = document.createElement("div");
        top.className = "item-top";
        top.append(title);

        const completionLabel = document.createElement("label");
        completionLabel.className = "completion-control";
        const checkbox = document.createElement("input");
        checkbox.type = "checkbox";
        const isCompleted = selectedMember !== "" && item.completedByMember?.[selectedMember] === true;
        checkbox.checked = isCompleted;
        checkbox.disabled = selectedMember === "";
        checkbox.setAttribute("aria-label", `${labels[type]}: ${item.title}`);
        checkbox.addEventListener("change", () => {
          if (checkbox.checked) {
            item.completedByMember[selectedMember] = true;
          } else {
            delete item.completedByMember[selectedMember];
            delete item.ratingByMember[selectedMember];
          }
          saveItems();
          clearRecommendation();
          render();
        });
        completionLabel.append(checkbox);

        const rating = document.createElement("div");
        rating.className = `star-rating${isCompleted ? " is-active" : " is-disabled"}`;
        rating.setAttribute("role", "group");
        rating.setAttribute("aria-label", `Оценка для «${item.title}»`);
        const selectedRating = selectedMember ? item.ratingByMember?.[selectedMember] : null;
        for (let star = 1; star <= 5; star += 1) {
          const button = document.createElement("button");
          button.type = "button";
          button.className = "star-button";
          button.textContent = star <= (selectedRating || 0) ? "★" : "☆";
          button.disabled = !isCompleted;
          button.setAttribute("aria-label", `${star} ${star === 1 ? "звезда" : star < 5 ? "звезды" : "звёзд"}`);
          button.setAttribute("aria-pressed", String(selectedRating === star));
          button.addEventListener("click", () => {
            item.ratingByMember[selectedMember] = star;
            saveItems();
            render();
          });
          rating.append(button);
        }
        const ratingView = document.createElement("span");
        ratingView.className = "rating-view";
        const familyAverageRating = getFamilyAverageRating(item);
        const personalRatingMissing = selectedRating === null || selectedRating === undefined;
        const familyRatingText = familyAverageRating === null ? "" : `семья: ${formatFamilyAverageRating(familyAverageRating)}`;
        ratingView.textContent = personalRatingMissing
          ? ["не оценено", familyRatingText].filter(Boolean).join(" · ")
          : familyRatingText;

        const remove = document.createElement("button");
        remove.type = "button";
        remove.className = "delete-button";
        remove.textContent = "✕";
        remove.setAttribute("aria-label", `Удалить «${item.title}»`);
        remove.addEventListener("click", () => {
          if (!window.confirm("Удалить?")) return;
          items = items.filter((entry) => entry.id !== item.id);
          saveItems();
          clearRecommendation();
          render();
        });

        const controls = document.createElement("div");
        controls.className = "item-controls";
        controls.append(completionLabel, top, rating, ratingView, remove);
        card.append(controls);
        row.append(card);
        lists[type].append(row);
      }
    }
  }

  form.addEventListener("submit", (event) => {
    event.preventDefault();
    const title = titleInput.value.trim();
    if (!title) {
      hint.textContent = "Введите название, чтобы добавить запись.";
      titleInput.setAttribute("aria-invalid", "true");
      titleInput.focus();
      return;
    }
    const selectedType = typeInput.value;
    const normalizedTitle = title.toLocaleLowerCase("ru");
    if (items.some((item) => item.type === selectedType && item.title.trim().toLocaleLowerCase("ru") === normalizedTitle)) {
      hint.textContent = "Уже есть в списке";
      titleInput.removeAttribute("aria-invalid");
      titleInput.focus();
      return;
    }
    hint.textContent = "";
    titleInput.removeAttribute("aria-invalid");
    items.unshift({ id: `${Date.now()}-${Math.random().toString(36).slice(2, 9)}`, title, type: selectedType, completedByMember: {}, ratingByMember: {} });
    saveItems();
    render();
    form.reset();
    titleInput.focus();
  });

  titleInput.addEventListener("input", () => {
    if (titleInput.value.trim()) {
      hint.textContent = "";
      titleInput.removeAttribute("aria-invalid");
    }
  });

  searchInput.addEventListener("input", () => {
    searchQuery = searchInput.value.trim().toLocaleLowerCase("ru");
    render();
  });

  onlyUnmarkedInput.addEventListener("change", () => {
    onlyUnmarked = onlyUnmarkedInput.checked;
    saveViewSettings();
    render();
  });

  sortOrderInput.addEventListener("change", () => {
    sortOrder = sortOrderInput.value;
    saveViewSettings();
    render();
  });

  pickTodayButton.addEventListener("click", () => pickRecommendation());

  render();
  renderFamilyMembers();
})();
